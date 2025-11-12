const express = require('express');
const session = require('express-session');
const cors = require('cors');
const path = require('path');
const http = require('http');
const socketIo = require('socket.io');
const helmet = require('helmet');
const compression = require('compression');
const multer = require('multer');
const fs = require('fs').promises;
require('dotenv').config();

const { requireAuth, requireGuest, checkSessionTimeout, login, logout, getCurrentUser, verifySessionIntegrity } = require('./middleware/auth');
const { db } = require('./config/database');
const whatsappManager = require('./utils/whatsappManager');
const logger = require('./utils/logger');
const { validate, schemas } = require('./utils/validator');
const { apiLimiter, authLimiter, messageLimiter, webhookLimiter, accountLimiter } = require('./utils/rateLimiter');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: process.env.NODE_ENV === 'production' ? false : '*',
    methods: ['GET', 'POST']
  }
});

// ============================================================================
// MIDDLEWARE
// ============================================================================

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'", "https://cdnjs.cloudflare.com", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "ws:", "wss:"]
    }
  }
}));

// Compression
app.use(compression());

// CORS
app.use(cors({
  origin: process.env.NODE_ENV === 'production' ? false : '*',
  credentials: true
}));

// Body parsers with increased limits for media
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Multer configuration for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024 // 25MB
  }
});

// Static files
app.use(express.static(path.join(__dirname, 'public')));

// Session configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'your-secret-key-change-this',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    sameSite: 'strict'
  }
}));

// Session timeout check
app.use(checkSessionTimeout);

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path} - ${req.ip}`);
  next();
});

// ============================================================================
// SOCKET.IO
// ============================================================================

io.on('connection', (socket) => {
  logger.info(`Client connected: ${socket.id}`);

  socket.on('disconnect', () => {
    logger.info(`Client disconnected: ${socket.id}`);
  });

  socket.on('subscribe-account', (accountId) => {
    socket.join(`account-${accountId}`);
    logger.debug(`Socket ${socket.id} subscribed to account ${accountId}`);
  });
});

// Helper function to emit socket events
const emitToAll = (event, data) => {
  io.emit(event, data);
};

const emitToAccount = (accountId, event, data) => {
  io.to(`account-${accountId}`).emit(event, data);
};

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

app.get('/login', requireGuest, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.post('/api/auth/login', authLimiter, validate(schemas.login), login);
app.post('/api/auth/logout', logout);
app.get('/api/auth/user', getCurrentUser);

// ============================================================================
// DASHBOARD ROUTES
// ============================================================================

app.get('/', (req, res) => {
  res.redirect('/dashboard.html');
});

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/dashboard.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// ============================================================================
// API ROUTES
// ============================================================================

// Health check
app.get('/api/health', (req, res) => {
  const queueStatus = db.getQueueStatus();
  const cacheStats = db.getCacheStats();
  const metrics = whatsappManager.getMetrics();

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    queue: queueStatus,
    cache: cacheStats,
    metrics: metrics
  });
});

// ============================================================================
// ACCOUNTS API
// ============================================================================

app.get('/api/accounts', requireAuth, apiLimiter, async (req, res) => {
  try {
    const accounts = await db.getAccounts();
    
    // Enrich with real-time status
    const enrichedAccounts = accounts.map(account => ({
      ...account,
      runtime_status: whatsappManager.getAccountStatus(account.id)
    }));
    
    res.json(enrichedAccounts);
  } catch (error) {
    logger.error('Error fetching accounts:', error);
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

app.post('/api/accounts', requireAuth, accountLimiter, validate(schemas.createAccount), async (req, res) => {
  try {
    const { name, description } = req.body;
    
    const account = await whatsappManager.createAccount(name, description);
    
    // Emit socket event
    emitToAll('account-created', account);
    
    res.json(account);
  } catch (error) {
    logger.error('Error creating account:', error);
    res.status(500).json({ error: 'Failed to create account', message: error.message });
  }
});

app.get('/api/accounts/:id', requireAuth, apiLimiter, async (req, res) => {
  try {
    const account = await db.getAccount(req.params.id);
    
    if (!account) {
      return res.status(404).json({ error: 'Account not found' });
    }
    
    // Add runtime status
    account.runtime_status = whatsappManager.getAccountStatus(account.id);
    
    res.json(account);
  } catch (error) {
    logger.error(`Error fetching account ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to fetch account' });
  }
});

app.delete('/api/accounts/:id', requireAuth, apiLimiter, async (req, res) => {
  try {
    await whatsappManager.deleteAccount(req.params.id);
    
    // Emit socket event
    emitToAll('account-deleted', { id: req.params.id });
    
    res.json({ success: true });
  } catch (error) {
    logger.error(`Error deleting account ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to delete account', message: error.message });
  }
});

// Get QR code
app.get('/api/accounts/:id/qr', requireAuth, apiLimiter, async (req, res) => {
  try {
    const qrCode = whatsappManager.getQRCode(req.params.id);
    
    if (!qrCode) {
      return res.status(404).json({ error: 'QR code not available' });
    }
    
    res.json({ qr_code: qrCode });
  } catch (error) {
    logger.error(`Error fetching QR code for ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to fetch QR code' });
  }
});

// ============================================================================
// WEBHOOKS API
// ============================================================================

app.get('/api/accounts/:id/webhooks', requireAuth, apiLimiter, async (req, res) => {
  try {
    const webhooks = await db.getWebhooks(req.params.id);
    res.json(webhooks);
  } catch (error) {
    logger.error(`Error fetching webhooks for account ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to fetch webhooks' });
  }
});

app.post('/api/accounts/:id/webhooks', requireAuth, webhookLimiter, async (req, res) => {
  try {
    const { url, secret, is_active } = req.body;
    const account_id = req.params.id;
    
    if (!url) {
      return res.status(400).json({ error: 'Webhook URL is required' });
    }
    
    const webhookData = {
      id: require('uuid').v4(),
      account_id,
      url,
      secret: secret || null,
      is_active: is_active !== false,
      created_at: new Date().toISOString()
    };

    const webhook = await db.createWebhook(webhookData);
    
    // Emit socket event
    emitToAccount(account_id, 'webhook-created', webhook);
    
    res.json(webhook);
  } catch (error) {
    logger.error('Error creating webhook:', error);
    res.status(500).json({ error: 'Failed to create webhook', message: error.message });
  }
});

app.delete('/api/accounts/:accountId/webhooks/:webhookId', requireAuth, apiLimiter, async (req, res) => {
  try {
    const { accountId, webhookId } = req.params;
    
    await db.deleteWebhook(webhookId);
    
    // Emit socket event
    emitToAccount(accountId, 'webhook-deleted', { id: webhookId });
    
    res.json({ success: true });
  } catch (error) {
    logger.error(`Error deleting webhook ${req.params.webhookId}:`, error);
    res.status(500).json({ error: 'Failed to delete webhook', message: error.message });
  }
});

app.post('/api/webhooks', requireAuth, webhookLimiter, validate(schemas.createWebhook), async (req, res) => {
  try {
    const { account_id, url, secret, is_active } = req.body;
    
    const webhookData = {
      id: require('uuid').v4(),
      account_id,
      url,
      secret: secret || '',
      is_active: is_active !== false,
      created_at: new Date().toISOString()
    };

    const webhook = await db.createWebhook(webhookData);
    
    // Emit socket event
    emitToAccount(account_id, 'webhook-created', webhook);
    
    res.json(webhook);
  } catch (error) {
    logger.error('Error creating webhook:', error);
    res.status(500).json({ error: 'Failed to create webhook', message: error.message });
  }
});

app.patch('/api/webhooks/:id/toggle', requireAuth, apiLimiter, async (req, res) => {
  try {
    const webhook = await db.getWebhook(req.params.id);
    
    if (!webhook) {
      return res.status(404).json({ error: 'Webhook not found' });
    }

    const updatedWebhook = await db.updateWebhook(req.params.id, {
      is_active: !webhook.is_active,
      updated_at: new Date().toISOString()
    });

    // Emit socket event
    emitToAccount(webhook.account_id, 'webhook-updated', updatedWebhook);

    res.json(updatedWebhook);
  } catch (error) {
    logger.error(`Error toggling webhook ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to toggle webhook' });
  }
});

app.delete('/api/webhooks/:id', requireAuth, apiLimiter, async (req, res) => {
  try {
    const webhook = await db.getWebhook(req.params.id);
    
    if (!webhook) {
      return res.status(404).json({ error: 'Webhook not found' });
    }

    await db.deleteWebhook(req.params.id);

    // Emit socket event
    emitToAccount(webhook.account_id, 'webhook-deleted', { id: req.params.id });

    res.json({ success: true });
  } catch (error) {
    logger.error(`Error deleting webhook ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to delete webhook', message: error.message });
  }
});

// Get webhook secrets (for n8n configuration)
app.get('/api/accounts/:id/webhook-secrets', requireAuth, apiLimiter, async (req, res) => {
  try {
    const webhooks = await db.getWebhooks(req.params.id);
    const webhookSecrets = webhooks.map(webhook => ({
      id: webhook.id,
      url: webhook.url,
      secret: webhook.secret,
      is_active: webhook.is_active
    }));
    res.json(webhookSecrets);
  } catch (error) {
    logger.error(`Error fetching webhook secrets for ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to fetch webhook secrets' });
  }
});

// ============================================================================
// MESSAGING API
// ============================================================================

// Send text message
app.post('/api/send', requireAuth, messageLimiter, validate(schemas.sendMessage), async (req, res) => {
  try {
    const { account_id, number, message } = req.body;
    
    const result = await whatsappManager.sendMessage(account_id, number, message);
    
    // Emit socket event
    emitToAccount(account_id, 'message-sent', result);
    
    res.json(result);
  } catch (error) {
    logger.error('Error sending message:', error);
    res.status(500).json({ error: 'Failed to send message', message: error.message });
  }
});

// Send media
app.post('/api/send-media', requireAuth, messageLimiter, upload.single('media'), async (req, res) => {
  try {
    const { account_id, number, caption } = req.body;
    const file = req.file;
    
    if (!account_id || !number) {
      return res.status(400).json({ error: 'account_id and number are required' });
    }
    
    if (!file) {
      return res.status(400).json({ error: 'Media file is required' });
    }
    
    // Convert file to base64
    const mediaData = {
      data: file.buffer.toString('base64'),
      mimetype: file.mimetype,
      filename: file.originalname
    };
    
    const result = await whatsappManager.sendMedia(
      account_id,
      number,
      mediaData,
      caption || '',
      {}
    );
    
    // Emit socket event
    emitToAccount(account_id, 'media-sent', result);
    
    res.json(result);
  } catch (error) {
    logger.error('Error sending media:', error);
    res.status(500).json({ error: 'Failed to send media', message: error.message });
  }
});

// Webhook reply (authenticated via webhook secret)
app.post('/api/webhook-reply', apiLimiter, validate(schemas.webhookReply), async (req, res) => {
  try {
    const { account_id, number, message, webhook_secret, media, caption } = req.body;
    const isN8n = req.headers['user-agent']?.includes('n8n') || req.query.source === 'n8n';
    
    // Verify webhook secret
    const webhooks = await db.getWebhooks(account_id);
    const validWebhook = webhooks.find(webhook => 
      webhook.secret === webhook_secret && webhook.is_active
    );

    if (!validWebhook) {
      logger.warn(`Invalid webhook secret attempt for account ${account_id}`);
      return res.status(401).json({ error: 'Invalid webhook secret' });
    }

    // For n8n requests, respond immediately and process in background
    if (isN8n) {
      res.json({ status: 'pending', message: 'Message queued for delivery' });
      
      // Process in background
      const sendPromise = media && media.data && media.mimetype
        ? whatsappManager.sendMedia(account_id, number, media, caption || message || '')
        : whatsappManager.sendMessage(account_id, number, message);
      
      sendPromise
        .then(result => logger.info(`Background message sent: ${result.success}`))
        .catch(err => logger.error(`Background message error:`, err));
    } else {
      // For regular clients, wait for result
      const result = media && media.data && media.mimetype
        ? await whatsappManager.sendMedia(account_id, number, media, caption || message || '')
        : await whatsappManager.sendMessage(account_id, number, message);
      
      res.json(result);
    }
  } catch (error) {
    logger.error('Error sending webhook reply:', error);
    res.status(500).json({ error: 'Failed to send message', message: error.message });
  }
});

// ============================================================================
// MESSAGE LOGS API
// ============================================================================

app.get('/api/accounts/:id/logs', requireAuth, apiLimiter, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const offset = parseInt(req.query.offset) || 0;
    
    const logs = await db.getMessageLogs(req.params.id, limit);
    res.json(logs);
  } catch (error) {
    logger.error(`Error fetching logs for account ${req.params.id}:`, error);
    res.status(500).json({ error: 'Failed to fetch message logs' });
  }
});

// Get all messages across all accounts
app.get('/api/messages', requireAuth, apiLimiter, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const offset = parseInt(req.query.offset) || 0;
    
    // Get all messages from database
    const logs = await db.getAllMessageLogs(limit, offset);
    res.json(logs);
  } catch (error) {
    logger.error('Error fetching messages:', error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// ============================================================================
// STATISTICS API
// ============================================================================

app.get('/api/stats', requireAuth, apiLimiter, async (req, res) => {
  try {
    const accounts = await db.getAccounts();
    const totalAccounts = accounts.length;
    const activeAccounts = accounts.filter(a => 
      whatsappManager.getAccountStatus(a.id) === 'ready'
    ).length;
    
    let totalMessages = 0;
    let successMessages = 0;
    
    for (const account of accounts) {
      const stats = await db.getMessageStats(account.id);
      totalMessages += stats.total;
      successMessages += stats.success;
    }
    
    const successRate = totalMessages > 0 ? Math.round((successMessages / totalMessages) * 100) : 0;
    
    res.json({
      totalAccounts,
      activeAccounts,
      totalMessages,
      successMessages,
      successRate,
      queueStatus: db.getQueueStatus(),
      metrics: whatsappManager.getMetrics()
    });
  } catch (error) {
    logger.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// ============================================================================
// PUBLIC WEBHOOK ENDPOINT
// ============================================================================

app.post('/webhook/:accountId', async (req, res) => {
  try {
    const { accountId } = req.params;
    const messageData = req.body;
    
    await db.logMessage({
      account_id: accountId,
      direction: 'webhook_incoming',
      status: 'success',
      message: JSON.stringify(messageData),
      created_at: new Date().toISOString()
    });
    
    res.json({ success: true });
  } catch (error) {
    logger.error('Error processing incoming webhook:', error);
    res.status(500).json({ error: 'Failed to process webhook' });
  }
});

// ============================================================================
// VIEW ROUTES (JSON endpoints for dashboard)
// ============================================================================

app.get('/views/dashboard', requireAuth, async (req, res) => {
  try {
    const accounts = await db.getAccounts();
    let totalMessages = 0;
    let successMessages = 0;

    for (const account of accounts) {
      const stats = await db.getMessageStats(account.id);
      totalMessages += stats.total;
      successMessages += stats.success;
    }

    const stats = {
      total: totalMessages,
      success: successMessages,
      successRate: totalMessages > 0 ? Math.round((successMessages / totalMessages) * 100) : 0
    };
    
    res.json({ accounts, stats });
  } catch (error) {
    logger.error('Error loading dashboard data:', error);
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
});

app.get('/views/accounts', requireAuth, async (req, res) => {
  try {
    const accounts = await db.getAccounts();
    res.json(accounts);
  } catch (error) {
    logger.error('Error loading accounts:', error);
    res.status(500).json({ error: 'Failed to load accounts' });
  }
});

app.get('/views/webhooks', requireAuth, async (req, res) => {
  try {
    const accounts = await db.getAccounts();
    const webhooks = {};
    
    for (const account of accounts) {
      webhooks[account.id] = await db.getWebhooks(account.id);
    }
    
    res.json({ accounts, webhooks });
  } catch (error) {
    logger.error('Error loading webhooks:', error);
    res.status(500).json({ error: 'Failed to load webhooks' });
  }
});

app.get('/views/messages', requireAuth, async (req, res) => {
  try {
    const accounts = await db.getAccounts();
    const messages = {};
    
    for (const account of accounts) {
      messages[account.id] = await db.getMessageLogs(account.id, 50);
    }
    
    res.json({ accounts, messages });
  } catch (error) {
    logger.error('Error loading messages:', error);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// ============================================================================
// ERROR HANDLING
// ============================================================================

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found', path: req.path });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  
  res.status(err.status || 500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'An error occurred'
  });
});

// ============================================================================
// INITIALIZATION
// ============================================================================

async function initializeApp() {
  try {
    logger.info('Initializing WhatsApp Multi-Automation System V2...');
    
    // Create sessions directory
    const fs = require('fs-extra');
    await fs.ensureDir('./sessions');
    
    // Initialize existing accounts
    await whatsappManager.initializeExistingAccounts();
    
    logger.info('System initialized successfully!');
  } catch (error) {
    logger.error('Error initializing app:', error);
  }
}

// ============================================================================
// HEALTH CHECK & MONITORING ENDPOINTS
// ============================================================================

// Health check for monitoring services (no auth required)
app.get('/health', (req, res) => {
  const health = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    memory: {
      used: Math.floor(process.memoryUsage().heapUsed / 1024 / 1024),
      total: Math.floor(process.memoryUsage().heapTotal / 1024 / 1024),
      rss: Math.floor(process.memoryUsage().rss / 1024 / 1024)
    },
    accounts: {
      total: whatsappManager.clients.size,
      connected: Array.from(whatsappManager.accountStatus.values())
        .filter(s => s === 'ready').length
    }
  };
  
  res.json(health);
});

// Readiness check for Render (checks database connection)
app.get('/ready', async (req, res) => {
  try {
    await db.getAccounts();
    res.json({ 
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Readiness check failed:', error);
    res.status(503).json({ 
      status: 'not ready', 
      database: 'disconnected',
      error: error.message 
    });
  }
});

// ============================================================================
// GLOBAL ERROR HANDLER
// ============================================================================

// Handle async errors
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Global error handler (must be last)
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', {
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method
  });
  
  // Database connection errors
  if (err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT' || err.code === '57P01') {
    return res.status(503).json({
      error: 'Service temporarily unavailable',
      message: 'Database connection issue. Please try again in a moment.',
      code: 'DB_UNAVAILABLE'
    });
  }
  
  // Rate limit errors
  if (err.status === 429) {
    return res.status(429).json({
      error: 'Too many requests',
      message: 'You are being rate limited. Please slow down.',
      retryAfter: err.retryAfter
    });
  }
  
  // Validation errors
  if (err.name === 'ValidationError' || err.isJoi) {
    return res.status(400).json({
      error: 'Validation error',
      message: err.message,
      details: err.details
    });
  }
  
  // Generic server error
  res.status(err.status || 500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'production' 
      ? 'Something went wrong on our end' 
      : err.message,
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
  });
});

// ============================================================================
// START SERVER
// ============================================================================

// Validate critical environment variables
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'your-secret-key-change-this') {
  logger.error('❌ SESSION_SECRET environment variable must be set with a secure random value!');
  process.exit(1);
}

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  logger.error('❌ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set!');
  process.exit(1);
}

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  logger.info(`🚀 WhatsApp Multi-Automation V2 running on port ${PORT}`);
  logger.info(`📱 Dashboard: http://localhost:${PORT}/dashboard`);
  logger.info(`🔐 Login: http://localhost:${PORT}/login`);
  logger.info(`💚 Health: http://localhost:${PORT}/health`);
  logger.info(`✅ Ready: http://localhost:${PORT}/ready`);
  logger.info(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
  
  initializeApp();
});

// ============================================================================
// GRACEFUL SHUTDOWN
// ============================================================================

const shutdown = async (signal) => {
  logger.info(`${signal} received, shutting down gracefully...`);
  
  // Flush pending messages
  try {
    await db.flushMessageQueue();
    logger.info('Message queue flushed');
  } catch (error) {
    logger.error('Error flushing message queue:', error);
  }
  
  // Close server
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
  
  // Force exit after 30 seconds
  setTimeout(() => {
    logger.error('Forcefully shutting down');
    process.exit(1);
  }, 30000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception:', error);
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection at:', promise, 'reason:', reason);
});

module.exports = { app, server, io, emitToAll, emitToAccount };
