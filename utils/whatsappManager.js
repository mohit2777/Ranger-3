const { Client, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../config/database');
const axios = require('axios');
const logger = require('./logger');
const RemoteAuth = require('./RemoteAuth');

class WhatsAppManager {
  constructor() {
    this.clients = new Map(); // Store active WhatsApp clients
    this.qrCodes = new Map(); // Store QR codes for each account
    this.accountStatus = new Map(); // Store account status
    this.messageQueues = new Map(); // Message queues per account
    this.numberFormatCache = new Map(); // Cached formatted numbers
    this.webhookSecretCache = new Map(); // Cached webhook secrets
    this.reconnecting = new Set(); // Track accounts currently reconnecting
    this.eventHandlers = new Map(); // Store event handlers for cleanup
    
    // Performance metrics
    this.metrics = {
      messagesProcessed: 0,
      messagesFailed: 0,
      webhooksDelivered: 0,
      webhooksFailed: 0
    };
    
    // Cleanup caches periodically
    setInterval(() => this.cleanupCaches(), 3600000); // Every hour
    
    // Cleanup disconnected accounts periodically
    setInterval(() => this.cleanupDisconnectedAccounts(), 600000); // Every 10 minutes
  }

  // Create a new WhatsApp account instance with optimizations
  async createAccount(accountName, description = '') {
    let accountId;
    const startTime = Date.now();
    
    try {
      accountId = uuidv4();

      // Create account in database first
      const accountData = {
        id: accountId,
        name: accountName,
        description: description,
        status: 'initializing',
        created_at: new Date().toISOString(),
        metadata: { created_by: 'system', version: '3.0', auth: 'remote' }
      };

      const account = await db.createAccount(accountData);
      
      // Initialize WhatsApp client with RemoteAuth (database-backed sessions)
      const client = new Client({
        authStrategy: new RemoteAuth({
          accountId: accountId,
          dataPath: './wa-sessions-temp' // Temporary directory for session files
        }),
        puppeteer: {
          headless: true,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu',
            '--disable-extensions',
            '--disable-default-apps',
            '--mute-audio',
            '--no-default-browser-check',
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding',
            '--disable-background-networking',
            '--disable-breakpad',
            '--disable-sync',
            '--disable-translate',
            '--metrics-recording-only',
            '--disable-hang-monitor'
          ],
          defaultViewport: { width: 800, height: 600 }
        },
        queueOptions: { 
          messageProcessingTimeoutMs: 15000,
          concurrency: 5
        }
      });

      // Set up event handlers
      this.setupEventHandlers(client, accountId);

      // Store client reference
      this.clients.set(accountId, client);
      this.accountStatus.set(accountId, 'initializing');

      // Initialize client asynchronously
      client.initialize().catch(err => {
        logger.error(`Client initialization error for ${accountId}:`, err);
        this.accountStatus.set(accountId, 'error');
        db.updateAccount(accountId, { 
          status: 'error', 
          error_message: err.message,
          updated_at: new Date().toISOString() 
        }).catch(e => logger.error('Failed to update account status:', e));
      });

      const processingTime = Date.now() - startTime;
      logger.info(`Account created: ${accountId} (${accountName}) in ${processingTime}ms [RemoteAuth]`);
      
      return account;
    } catch (error) {
      logger.error('Error creating WhatsApp account:', error);
      if (accountId) {
        this.accountStatus.set(accountId, 'error');
      }
      throw error;
    }
  }

  // Set up event handlers for WhatsApp client
  setupEventHandlers(client, accountId) {
    // Remove existing listeners first to prevent memory leaks
    client.removeAllListeners();
    
    // Define handlers
    const handlers = {};
    client.on('qr', async (qr) => {
      try {
        const qrDataUrl = await qrcode.toDataURL(qr);
        this.qrCodes.set(accountId, qrDataUrl);
        
        await db.updateAccount(accountId, { 
          status: 'qr_ready',
          qr_code: qrDataUrl,
          updated_at: new Date().toISOString()
        });
        
        this.accountStatus.set(accountId, 'qr_ready');
        logger.info(`QR code generated for account ${accountId}`);
      } catch (error) {
        logger.error(`Error generating QR code for ${accountId}:`, error);
      }
    });

    client.on('ready', async () => {
      try {
        await db.updateAccount(accountId, { 
          status: 'ready',
          phone_number: client.info.wid.user,
          last_active_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
        
        this.accountStatus.set(accountId, 'ready');
        this.qrCodes.delete(accountId);
        
        logger.info(`WhatsApp client ready for account ${accountId} (${client.info.wid.user})`);
        
        // Save session after successful connection
        if (client.authStrategy instanceof RemoteAuth) {
          try {
            const session = await client.authStrategy.getAuthInfo?.();
            if (session) {
              await client.authStrategy.save(session);
              logger.info(`Session persisted for account ${accountId}`);
            }
          } catch (sessionError) {
            logger.warn(`Could not persist session for ${accountId}:`, sessionError.message);
          }
        }
      } catch (error) {
        logger.error(`Error updating account status for ${accountId}:`, error);
      }
    });

    client.on('authenticated', async (session) => {
      try {
        logger.info(`WhatsApp client authenticated for account ${accountId}`);
        
        // Wait for session to stabilize
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        // Verify session has required fields
        if (!session || !session.WABrowserId || !session.WASecretBundle) {
          logger.warn(`Incomplete session for ${accountId}, skipping save`);
          return;
        }
        
        // Save session data to database for persistence
        if (client.authStrategy instanceof RemoteAuth) {
          await client.authStrategy.save(session);
          logger.info(`Session data saved to database for account ${accountId}`);
        }
      } catch (error) {
        logger.error(`Error saving session for ${accountId}:`, error);
        // Don't throw - allow connection to continue
      }
    });

    client.on('loading_screen', (percent, message) => {
      logger.info(`[${accountId}] Loading... ${percent}% - ${message}`);
    });

    client.on('remote_session_saved', async () => {
      logger.info(`[${accountId}] Remote session saved event triggered`);
    });

    client.on('auth_failure', async (msg) => {
      try {
        await db.updateAccount(accountId, { 
          status: 'auth_failed',
          error_message: msg,
          updated_at: new Date().toISOString()
        });
        
        this.accountStatus.set(accountId, 'auth_failed');
        logger.error(`Authentication failed for account ${accountId}:`, msg);
      } catch (error) {
        logger.error(`Error updating auth failure status for ${accountId}:`, error);
      }
    });

    client.on('disconnected', async (reason) => {
      try {
        await db.updateAccount(accountId, { 
          status: 'disconnected',
          error_message: reason,
          updated_at: new Date().toISOString()
        });
        
        this.accountStatus.set(accountId, 'disconnected');
        logger.warn(`WhatsApp client disconnected for account ${accountId}:`, reason);
        
        // Clear session data on disconnect (will require QR scan to reconnect)
        if (reason === 'LOGOUT' || reason === 'NAVIGATION') {
          await db.clearSessionData(accountId);
          logger.info(`Session data cleared for disconnected account ${accountId}`);
        }
      } catch (error) {
        logger.error(`Error updating disconnected status for ${accountId}:`, error);
      }
    });

    client.on('message', async (message) => {
      try {
        await this.handleIncomingMessage(client, accountId, message);
      } catch (error) {
        logger.error(`Error handling incoming message for ${accountId}:`, error);
      }
    });

    client.on('message_create', async (message) => {
      // Handle sent messages
      if (message.fromMe) {
        try {
          await db.updateAccount(accountId, { 
            last_active_at: new Date().toISOString()
          });
        } catch (error) {
          logger.error(`Error updating last_active_at for ${accountId}:`, error);
        }
      }
    });
  }

  // Handle incoming messages with improved error handling
  async handleIncomingMessage(client, accountId, message) {
    const startTime = Date.now();
    
    try {
      const chat = await message.getChat();
      
      // Prepare message data
      const messageData = {
        account_id: accountId,
        direction: 'incoming',
        message_id: message.id._serialized,
        sender: message.from,
        recipient: message.to,
        message: message.body,
        timestamp: message.timestamp,
        type: message.type,
        chat_id: chat.id._serialized,
        is_group: chat.isGroup,
        group_name: chat.isGroup ? chat.name : null,
        status: 'success',
        processing_time_ms: null,
        created_at: new Date().toISOString()
      };

      // Add media data if present
      if (message.hasMedia) {
        try {
          const media = await message.downloadMedia();
          messageData.media = {
            mimetype: media.mimetype,
            filename: media.filename || 'media',
            size: media.data ? Buffer.byteLength(media.data, 'base64') : 0
          };
        } catch (mediaError) {
          logger.error(`Error downloading media for message ${message.id._serialized}:`, mediaError);
        }
      }

      // Log message to database
      await db.logMessage(messageData);

      // Update last active timestamp
      await db.updateAccount(accountId, { 
        last_active_at: new Date().toISOString() 
      });

      // Send to webhooks asynchronously
      this.sendToWebhooks(accountId, messageData).catch(err => {
        logger.error(`Error sending to webhooks for ${accountId}:`, err);
      });

      const processingTime = Date.now() - startTime;
      messageData.processing_time_ms = processingTime;
      this.metrics.messagesProcessed++;

    } catch (error) {
      logger.error(`Error handling incoming message for ${accountId}:`, error);
      this.metrics.messagesFailed++;
      
      // Log error
      await db.logMessage({
        account_id: accountId,
        direction: 'incoming',
        status: 'failed',
        error_message: error.message,
        created_at: new Date().toISOString()
      });
    }
  }

  // Send message to webhooks with improved performance
  async sendToWebhooks(accountId, messageData) {
    try {
      const webhooks = await db.getWebhooks(accountId);
      
      if (!webhooks || webhooks.length === 0) return;
      
      // Filter active webhooks
      const activeWebhooks = webhooks.filter(webhook => webhook.is_active);
      
      if (activeWebhooks.length === 0) return;

      // Process webhooks in parallel
      const webhookPromises = activeWebhooks.map(webhook => 
        this.deliverWebhook(webhook, messageData, accountId)
      );
      
      await Promise.allSettled(webhookPromises);
      
    } catch (error) {
      logger.error(`Error sending to webhooks for account ${accountId}:`, error);
    }
  }

  // Deliver individual webhook with retry logic
  async deliverWebhook(webhook, messageData, accountId, retryCount = 0) {
    const startTime = Date.now();
    const maxRetries = 2;
    
    try {
      // Identify n8n webhooks for optimized handling
      const isN8n = webhook.url.includes('n8n') || webhook.url.includes('nodemation');
      const timeout = isN8n ? 5000 : 10000;
      
      // Optimize payload for n8n
      const payload = isN8n ? this.optimizePayloadForN8n(messageData) : messageData;
      
      const response = await axios.post(webhook.url, payload, {
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Secret': webhook.secret || '',
          'X-Account-ID': accountId,
          'User-Agent': 'WhatsApp-Multi-Automation/2.0'
        },
        timeout,
        validateStatus: (status) => status < 500 // Don't throw on 4xx errors
      });

      const processingTime = Date.now() - startTime;

      // Log successful delivery
      await db.logMessage({
        account_id: accountId,
        direction: 'webhook',
        status: response.status >= 200 && response.status < 300 ? 'success' : 'failed',
        webhook_id: webhook.id,
        webhook_url: webhook.url,
        response_status: response.status,
        processing_time_ms: processingTime,
        created_at: new Date().toISOString()
      });

      // Update webhook stats
      if (response.status >= 200 && response.status < 300) {
        await db.updateWebhook(webhook.id, {
          last_success_at: new Date().toISOString(),
          retry_count: 0
        });
        this.metrics.webhooksDelivered++;
      } else {
        throw new Error(`Webhook returned status ${response.status}`);
      }
      
      return { success: true, webhook_id: webhook.id };
      
    } catch (error) {
      const processingTime = Date.now() - startTime;
      this.metrics.webhooksFailed++;
      
      // Retry logic
      if (retryCount < maxRetries && !error.response) {
        logger.warn(`Retrying webhook ${webhook.id} (attempt ${retryCount + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1)));
        return this.deliverWebhook(webhook, messageData, accountId, retryCount + 1);
      }
      
      // Log failed delivery
      await db.logMessage({
        account_id: accountId,
        direction: 'webhook',
        status: 'failed',
        webhook_id: webhook.id,
        webhook_url: webhook.url,
        error_message: error.message,
        response_status: error.response?.status,
        processing_time_ms: processingTime,
        retry_count: retryCount,
        created_at: new Date().toISOString()
      });

      // Update webhook failure stats
      await db.updateWebhook(webhook.id, {
        last_failure_at: new Date().toISOString(),
        retry_count: (webhook.retry_count || 0) + 1
      });
      
      return { success: false, webhook_id: webhook.id, error: error.message };
    }
  }

  // Optimize payload for n8n
  optimizePayloadForN8n(messageData) {
    const { account_id, direction, sender, recipient, message, timestamp, type, chat_id, is_group } = messageData;
    
    return {
      account_id,
      direction,
      sender,
      recipient,
      message,
      timestamp,
      type,
      chat_id,
      is_group,
      optimized: true
    };
  }

  // Send message with queue management
  async sendMessage(accountId, number, message, options = {}) {
    const startTime = Date.now();
    
    // Initialize queue if needed
    if (!this.messageQueues.has(accountId)) {
      this.messageQueues.set(accountId, []);
    }
    
    const queue = this.messageQueues.get(accountId);
    const maxQueueSize = parseInt(process.env.WA_MESSAGE_QUEUE_SIZE) || 20;
    
    // Check queue size
    if (queue.length >= maxQueueSize) {
      throw new Error('Message queue is full. Please try again later.');
    }
    
    try {
      const client = this.clients.get(accountId);
      if (!client) {
        throw new Error('WhatsApp client not found for this account');
      }

      const status = this.accountStatus.get(accountId);
      if (status !== 'ready') {
        throw new Error(`WhatsApp client is not ready. Current status: ${status}`);
      }

      if (!client.pupPage || client.pupPage._closed) {
        throw new Error('WhatsApp client page is closed or not available');
      }

      // Format phone number
      const formattedNumber = this.getFormattedNumber(number);
      
      // Add to queue
      const queueItem = { 
        number: formattedNumber, 
        message, 
        options, 
        timestamp: Date.now() 
      };
      queue.push(queueItem);
      
      // Send message
      const result = await client.sendMessage(formattedNumber, message, options);
      
      // Remove from queue
      const index = queue.findIndex(item => 
        item.number === formattedNumber && 
        item.message === message && 
        item.timestamp === queueItem.timestamp
      );
      if (index !== -1) queue.splice(index, 1);
      
      const processingTime = Date.now() - startTime;

      // Log outgoing message
      await db.logMessage({
        account_id: accountId,
        direction: 'outgoing',
        message_id: result.id._serialized,
        sender: result.from,
        recipient: result.to,
        message: message,
        timestamp: result.timestamp,
        type: 'text',
        status: 'success',
        processing_time_ms: processingTime,
        created_at: new Date().toISOString()
      });

      // Update last active
      await db.updateAccount(accountId, { 
        last_active_at: new Date().toISOString() 
      });

      this.metrics.messagesProcessed++;
      
      return {
        success: true,
        messageId: result.id._serialized,
        timestamp: result.timestamp,
        processingTime
      };

    } catch (error) {
      this.metrics.messagesFailed++;
      
      // Log failed message
      await db.logMessage({
        account_id: accountId,
        direction: 'outgoing',
        recipient: number,
        message: message,
        status: 'failed',
        error_message: error.message,
        processing_time_ms: Date.now() - startTime,
        created_at: new Date().toISOString()
      });

      throw error;
    }
  }

  // Send media with validation and optimization
  async sendMedia(accountId, number, media, caption = '', options = {}) {
    const startTime = Date.now();
    
    // Validate media payload
    if (!media || (!media.data && !media.url)) {
      throw new Error('Invalid media payload. Expect { data | url, mimetype?, filename? }');
    }
    
    const client = this.clients.get(accountId);
    if (!client) {
      throw new Error('WhatsApp client not found for this account');
    }

    const status = this.accountStatus.get(accountId);
    if (status !== 'ready') {
      throw new Error(`WhatsApp client is not ready. Current status: ${status}`);
    }

    if (!client.pupPage || client.pupPage._closed) {
      throw new Error('WhatsApp client page is closed or not available');
    }

    try {
      // Prepare media data
      let base64Data = media.data || '';
      let mimetype = media.mimetype || '';
      let filename = media.filename || '';

      // Fetch from URL if provided
      if (media.url && !base64Data) {
        const response = await axios.get(media.url, { 
          responseType: 'arraybuffer',
          timeout: 30000,
          maxContentLength: 16 * 1024 * 1024 // 16MB limit
        });
        
        const buffer = Buffer.from(response.data);
        base64Data = buffer.toString('base64');
        mimetype = mimetype || response.headers['content-type'] || 'application/octet-stream';
        
        if (!filename) {
          try {
            const urlObj = new URL(media.url);
            filename = urlObj.pathname.split('/').pop() || '';
          } catch {}
        }
      }

      // Normalize base64
      const dataUrlPrefix = /^data:[^;]+;base64,/i;
      if (base64Data && dataUrlPrefix.test(base64Data)) {
        base64Data = base64Data.replace(dataUrlPrefix, '');
      }

      if (!mimetype) {
        throw new Error('mimetype is required when sending media');
      }

      // Check size limit
      const sizeBytes = Buffer.byteLength(base64Data, 'base64');
      const maxSize = 16 * 1024 * 1024; // 16MB
      if (sizeBytes > maxSize) {
        throw new Error(`Media too large (${(sizeBytes/1024/1024).toFixed(2)}MB). Max allowed ~16MB`);
      }

      // Build MessageMedia
      filename = filename || this.deriveDefaultFilename(mimetype);
      const msgMedia = new MessageMedia(mimetype, base64Data, filename);
      
      // Format number
      const formattedNumber = this.getFormattedNumber(number);
      
      // Send options
      const isAudio = typeof mimetype === 'string' && mimetype.startsWith('audio/');
      const sendOptions = { caption };
      
      if (isAudio && options.sendAudioAsVoice) {
        sendOptions.sendAudioAsVoice = true;
      } else if (options.sendMediaAsDocument) {
        sendOptions.sendMediaAsDocument = true;
      }
      
      const result = await client.sendMessage(formattedNumber, msgMedia, sendOptions);
      
      const processingTime = Date.now() - startTime;

      // Log outgoing media
      await db.logMessage({
        account_id: accountId,
        direction: 'outgoing',
        message_id: result.id?._serialized,
        sender: result.from,
        recipient: result.to,
        message: caption || '',
        type: 'media',
        media: {
          mimetype: mimetype,
          filename: filename,
          size: sizeBytes,
          source: media.url ? 'url' : 'base64'
        },
        status: 'success',
        timestamp: result.timestamp,
        processing_time_ms: processingTime,
        created_at: new Date().toISOString()
      });

      // Update last active
      await db.updateAccount(accountId, { 
        last_active_at: new Date().toISOString() 
      });

      this.metrics.messagesProcessed++;
      
      return {
        success: true,
        messageId: result.id?._serialized,
        timestamp: result.timestamp,
        processingTime
      };
      
    } catch (error) {
      this.metrics.messagesFailed++;
      
      logger.error(`Error sending media for account ${accountId}:`, error);
      
      await db.logMessage({
        account_id: accountId,
        direction: 'outgoing',
        recipient: number,
        message: caption || '',
        type: 'media',
        status: 'failed',
        error_message: error.message,
        processing_time_ms: Date.now() - startTime,
        created_at: new Date().toISOString()
      });

      throw error;
    }
  }

  // Derive default filename from mimetype
  deriveDefaultFilename(mimetype) {
    try {
      const ext = mimetype.split('/')[1] || 'bin';
      return `media.${ext}`;
    } catch {
      return 'media.bin';
    }
  }

  // Get formatted number with caching
  getFormattedNumber(number) {
    if (this.numberFormatCache.has(number)) {
      return this.numberFormatCache.get(number);
    }
    
    const formattedNumber = this.formatPhoneNumber(number);
    
    // Limit cache size
    if (this.numberFormatCache.size > 1000) {
      const firstKey = this.numberFormatCache.keys().next().value;
      this.numberFormatCache.delete(firstKey);
    }
    
    this.numberFormatCache.set(number, formattedNumber);
    return formattedNumber;
  }

  // Format phone number for WhatsApp
  formatPhoneNumber(number) {
    // If already has @c.us or @s.whatsapp.net, return as is
    if (number.includes('@')) {
      return number;
    }

    // Remove all non-digit characters (spaces, dashes, parentheses, etc.)
    let cleaned = number.replace(/[^\d]/g, '');

    // Remove leading zeros
    cleaned = cleaned.replace(/^0+/, '');

    // Handle different formats:
    // - 1234567890 (10 digits) -> add country code 91
    // - 911234567890 (12 digits with 91) -> use as is
    // - 11234567890 (11 digits) -> use as is
    
    if (cleaned.length === 10) {
      // Assume it's a local number without country code, add default country code 91
      cleaned = '91' + cleaned;
    }
    // For 11-15 digit numbers, assume they already have country code
    
    // Build WhatsApp JID
    return cleaned + '@c.us';
  }

  // Get QR code
  getQRCode(accountId) {
    return this.qrCodes.get(accountId);
  }

  // Get account status
  getAccountStatus(accountId) {
    return this.accountStatus.get(accountId);
  }

  // Get all account statuses
  getAllAccountStatuses() {
    const statuses = {};
    for (const [accountId, status] of this.accountStatus) {
      statuses[accountId] = status;
    }
    return statuses;
  }

  // Delete account
  async deleteAccount(accountId) {
    try {
      const client = this.clients.get(accountId);
      
      if (client) {
        // Remove all event listeners to prevent memory leaks
        client.removeAllListeners();
        
        // Destroy client (kills Chrome process)
        await client.destroy();
        
        // Clean up all references
        this.clients.delete(accountId);
      }
      
      // Clean up all account data
      this.qrCodes.delete(accountId);
      this.accountStatus.delete(accountId);
      this.messageQueues.delete(accountId);
      this.eventHandlers.delete(accountId);
      this.reconnecting.delete(accountId);

      // Clear session data from database
      await db.clearSessionData(accountId);
      
      // Delete from database
      await db.deleteAccount(accountId);
      
      logger.info(`Account fully deleted and cleaned up: ${accountId}`);
      
      // Force garbage collection if available
      if (global.gc) {
        global.gc();
        logger.info('Forced garbage collection after account deletion');
      }
      
      return true;
    } catch (error) {
      logger.error(`Error deleting account ${accountId}:`, error);
      throw error;
    }
  }

  // Initialize existing accounts from database
  async initializeExistingAccounts() {
    try {
      const accounts = await db.getAccounts();
      
      logger.info(`Initializing ${accounts.length} existing accounts...`);
      
      for (const account of accounts) {
        await this.reconnectAccount(account);
      }
      
      logger.info(`Finished initializing existing accounts`);
    } catch (error) {
      logger.error('Error initializing existing accounts:', error);
    }
  }

  // Reconnect to existing account
  async reconnectAccount(account) {
    // Prevent duplicate reconnection
    if (this.reconnecting.has(account.id)) {
      logger.warn(`Already reconnecting ${account.id}, skipping duplicate attempt`);
      return;
    }

    if (this.clients.has(account.id)) {
      logger.warn(`Client already exists for ${account.id}, skipping reconnection`);
      return;
    }

    this.reconnecting.add(account.id);
    
    try {
      logger.info(`Attempting to reconnect account: ${account.name} (${account.id})`);
      
      // Check if account has saved session data
      const hasSession = await db.hasSessionData(account.id);
      
      if (!hasSession) {
        logger.info(`No session data found for ${account.id}, will need QR scan`);
        await db.updateAccount(account.id, { 
          status: 'disconnected',
          updated_at: new Date().toISOString()
        });
        return;
      }

      // Initialize client with RemoteAuth
      const client = new Client({
        authStrategy: new RemoteAuth({
          accountId: account.id,
          dataPath: './wa-sessions-temp'
        }),
        puppeteer: {
          headless: true,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--disable-gpu',
            '--disable-extensions',
            '--disable-default-apps',
            '--mute-audio',
            '--no-default-browser-check',
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding'
          ],
          defaultViewport: { width: 800, height: 600 }
        },
        queueOptions: { 
          messageProcessingTimeoutMs: 15000,
          concurrency: 5
        }
      });

      this.setupEventHandlers(client, account.id);
      this.clients.set(account.id, client);
      this.accountStatus.set(account.id, 'initializing');

      await client.initialize();
      
      logger.info(`Reconnected to existing account: ${account.name} (${account.id}) [RemoteAuth]`);
    } catch (error) {
      logger.error(`Error reconnecting to account ${account.id}:`, error);
      
      await db.updateAccount(account.id, { 
        status: 'disconnected',
        error_message: error.message,
        updated_at: new Date().toISOString()
      });
      
      this.accountStatus.set(account.id, 'disconnected');
    } finally {
      this.reconnecting.delete(account.id);
    }
  }

  // Cleanup caches
  cleanupCaches() {
    // Clear number format cache if too large
    if (this.numberFormatCache.size > 1000) {
      const keysToDelete = Array.from(this.numberFormatCache.keys()).slice(0, 500);
      keysToDelete.forEach(key => this.numberFormatCache.delete(key));
      logger.info(`Cleaned up ${keysToDelete.length} entries from number format cache`);
    }

    // Clear webhook secret cache
    this.webhookSecretCache.clear();
    logger.info('Cleared webhook secret cache');
  }

  // Cleanup disconnected accounts to free memory
  async cleanupDisconnectedAccounts() {
    try {
      const accounts = await db.getAccounts();
      let cleanedCount = 0;
      
      for (const account of accounts) {
        const client = this.clients.get(account.id);
        const status = this.accountStatus.get(account.id);
        
        // Clean up if client exists but account is disconnected in database
        if (client && account.status === 'disconnected') {
          logger.info(`Cleaning up disconnected account: ${account.id}`);
          
          try {
            await client.destroy();
            this.clients.delete(account.id);
            this.accountStatus.delete(account.id);
            this.qrCodes.delete(account.id);
            this.eventHandlers.delete(account.id);
            cleanedCount++;
          } catch (cleanupError) {
            logger.error(`Error cleaning up account ${account.id}:`, cleanupError);
          }
        }
      }
      
      if (cleanedCount > 0) {
        logger.info(`Cleaned up ${cleanedCount} disconnected account(s)`);
        
        // Force garbage collection if available
        if (global.gc) {
          global.gc();
          logger.info('Forced garbage collection');
        }
      }
    } catch (error) {
      logger.error('Error in cleanup task:', error);
    }
  }

  // Get performance metrics
  getMetrics() {
    return {
      ...this.metrics,
      activeClients: this.clients.size,
      queueSizes: Object.fromEntries(
        Array.from(this.messageQueues.entries()).map(([id, queue]) => [id, queue.length])
      )
    };
  }
}

module.exports = new WhatsAppManager();
