# WhatsApp Multi-Automation System V2.0

An enhanced multi-account WhatsApp automation platform with improved data handling, modern dashboard, real-time webhooks, and comprehensive message logging using Supabase database.

## 🎯 Key Improvements Over V1

### Data Handling Enhancements
- **Smart Caching System**: LRU cache with TTL for database queries, reducing database load by up to 60%
- **Message Queue Batching**: Batch processing of message logs for better database performance
- **Connection Pooling**: Optimized Supabase client configuration for high-throughput scenarios
- **Request Validation**: Joi-based schema validation for all API endpoints
- **Error Recovery**: Automatic retry logic for failed webhook deliveries and database operations

### Performance Optimizations
- **Async Message Processing**: Non-blocking message logging and webhook delivery
- **Parallel Webhook Delivery**: Send to multiple webhooks simultaneously
- **Rate Limiting**: Configurable rate limits to prevent abuse
- **Compression**: GZIP compression for all responses
- **Optimized Indexes**: Enhanced database indexes for faster queries

### Security Improvements
- **Helmet.js Integration**: Security headers for XSS and clickjacking protection
- **Session Integrity Checks**: Verify session consistency across requests
- **Input Sanitization**: Prevent injection attacks on all inputs
- **Auth Rate Limiting**: Strict rate limiting on authentication endpoints
- **CSRF Protection**: Session-based CSRF tokens

### Monitoring & Logging
- **Winston Logger**: Structured logging with rotation and levels
- **Performance Metrics**: Track messages, webhooks, and queue sizes
- **Health Endpoints**: Monitor system status, memory, and uptime
- **Cache Statistics**: View cache hit rates and effectiveness

## 🚀 Features

### Core Features
- ✅ **Multi-Account Management**: Create and manage multiple WhatsApp accounts simultaneously
- ✅ **Modern Dashboard**: Beautiful dark theme with real-time updates via Socket.IO
- ✅ **QR Code Authentication**: Easy WhatsApp Web authentication
- ✅ **Webhook Support**: Individual webhooks per account with delivery tracking and retry logic
- ✅ **Message Logging**: Comprehensive logging with batch processing
- ✅ **Real-time Updates**: Live status updates and notifications
- ✅ **Secure Authentication**: Password-protected dashboard with session management
- ✅ **Media Support**: Send images, documents, audio, and video files
- ✅ **n8n Integration**: Optimized payload and timeout for n8n workflows

### Technical Features
- ✅ **Supabase Integration**: PostgreSQL database with enhanced schema
- ✅ **Socket.IO**: Real-time bidirectional communication
- ✅ **WhatsApp Web.js**: Official WhatsApp Web API integration
- ✅ **Session Persistence**: LocalAuth strategy for maintaining sessions
- ✅ **Error Handling**: Comprehensive error logging and recovery mechanisms
- ✅ **Responsive Design**: Mobile-friendly dashboard interface
- ✅ **Rate Limiting**: Configurable rate limits per endpoint
- ✅ **Request Validation**: Joi schema validation
- ✅ **Compression**: GZIP compression for bandwidth optimization

## 📋 Prerequisites

- Node.js 16.0.0 or higher
- npm or yarn package manager
- Supabase account and project
- WhatsApp account(s) for authentication

## 🛠️ Installation

### 1. Clone the repository

```bash
git clone <repository-url>
cd whatsapp-multi-automation-improved
```

### 2. Install dependencies

```bash
npm install
```

**Note**: On first run, WhatsApp Web.js may download a Chromium build (~100MB) for browser automation.

### 3. Create the database (Supabase)

1. Create a project at [https://supabase.com](https://supabase.com/)
2. Open SQL editor and run `supabase-schema.sql`
3. Copy your Project URL, anon key, and service role key

### 4. Configure environment variables

Create a `.env` file in project root (see `.env.example`):

```env
# Server
PORT=3000
NODE_ENV=development

# Dashboard auth
DASHBOARD_PASSWORD=your-secure-password
DASHBOARD_USERNAME=admin

# Sessions
SESSION_SECRET=your-super-secret-session-key-change-this-in-production

# Supabase
SUPABASE_URL=your-supabase-project-url
SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# Optional defaults
DEFAULT_WEBHOOK_URL=https://your-default-webhook.com/webhook

# Logging
LOG_LEVEL=info
LOG_FILE=logs/app.log

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# WhatsApp Configuration
WA_MESSAGE_QUEUE_SIZE=20
WA_MESSAGE_BATCH_SIZE=10
WA_MESSAGE_BATCH_INTERVAL=5000

# Cache Configuration
CACHE_TTL=60000
QUERY_CACHE_SIZE=1000
```

### 5. Run the application

**Development**:
```bash
npm run dev
```

**Production**:
```bash
npm start
```

The application runs at:
- Dashboard: [http://localhost:3000/dashboard](http://localhost:3000/dashboard)
- Login: [http://localhost:3000/login](http://localhost:3000/login)

### 6. Scripts (package.json)

- `start`: `node index.js`
- `dev`: `nodemon index.js`
- `test`: `node test.js`

## 📱 Usage

### 1. Access the Dashboard
1. Navigate to [http://localhost:3000/login](http://localhost:3000/login)
2. Use credentials from your `.env` file
3. You'll be redirected to the dashboard

### 2. Create WhatsApp Accounts
1. Click "Add Account" in the dashboard
2. Enter a name and optional description
3. The system will generate a QR code
4. Scan the QR code with your WhatsApp mobile app
5. Wait for the account to connect (status will change to "Ready")

### 3. Configure Webhooks
1. Click "Webhooks" on any account
2. Add webhook URLs to receive message notifications
3. Optionally add a secret for security
4. Enable/disable webhooks as needed

### 4. Send Messages
1. Click "Send" on any connected account
2. Enter the phone number (with or without country code)
3. Type your message or upload media
4. Click "Send Message"

### 5. Monitor Activity
- View real-time statistics on the dashboard
- Check message logs for each account
- Monitor webhook delivery status
- Track success/failure rates and performance metrics

## 🔧 API Endpoints

### Authentication
- `POST /api/auth/login` - Login to dashboard
- `POST /api/auth/logout` - Logout from dashboard
- `GET /api/auth/user` - Get current user info

### Accounts
- `GET /api/accounts` - Get all accounts
- `POST /api/accounts` - Create new account
- `GET /api/accounts/:id` - Get specific account
- `DELETE /api/accounts/:id` - Delete account
- `GET /api/accounts/:id/qr` - Get QR code for account

### Webhooks
- `GET /api/accounts/:id/webhooks` - Get webhooks for account
- `POST /api/webhooks` - Create new webhook
- `PATCH /api/webhooks/:id/toggle` - Toggle webhook status
- `DELETE /api/webhooks/:id` - Delete webhook
- `GET /api/accounts/:id/webhook-secrets` - List webhook IDs and secrets

### Messages
- `POST /api/send` - Send text message
- `POST /api/send-media` - Send media (image, video, audio, document)
- `POST /api/webhook-reply` - Send reply via webhook secret
- `GET /api/accounts/:id/logs` - Get message logs

### Statistics & Monitoring
- `GET /api/stats` - Get dashboard statistics
- `GET /api/health` - Service health, uptime, and metrics

### Public Webhook
- `POST /webhook/:accountId` - Receive incoming webhooks

### Dashboard Data Views (JSON)
- `GET /views/dashboard` - Dashboard overview data
- `GET /views/accounts` - All accounts data
- `GET /views/webhooks` - All webhooks data
- `GET /views/messages` - All messages data

## 🚀 n8n Integration

### How it works

1. **Outgoing to n8n (Webhooks)**
   - Add your n8n Webhook URL as a webhook in the dashboard
   - If the webhook URL contains "n8n" or "nodemation", the app automatically sends a streamlined payload and uses a shorter timeout (5s vs 10s)
   - Multiple webhooks are sent in parallel

2. **Replying from n8n**
   - To send a message back to WhatsApp from a workflow, call the app's existing APIs:
     - `POST /api/send` for text
     - `POST /api/send-media` for media
     - `POST /api/webhook-reply` for authenticated replies via webhook secret

### Payload sent to n8n

When the webhook URL includes "n8n" or "nodemation", the payload is optimized:

```json
{
  "account_id": "<uuid>",
  "direction": "incoming",
  "sender": "<jid or phone>",
  "recipient": "<jid or phone>",
  "message": "<text>",
  "timestamp": 1710000000,
  "type": "chat|image|...",
  "chat_id": "<chat id>",
  "is_group": false,
  "optimized": true
}
```

Headers included:
- `Content-Type: application/json`
- `X-Webhook-Secret: <secret if configured>`
- `X-Account-ID: <account uuid>`
- `User-Agent: WhatsApp-Multi-Automation/2.0`

Timeouts:
- n8n targets: 5s
- others: 10s

### Configure n8n to receive events

1. Create a Webhook node in n8n
2. Copy its production/test URL
3. In the app dashboard, open the account → Webhooks → Add the URL and optional secret
4. Deploy the n8n workflow

**Tip**: Validate the `X-Webhook-Secret` header in n8n if you set a secret.

### Send replies from n8n

Use an HTTP Request node:

**Text reply via `/api/send`**:
```json
{
  "method": "POST",
  "url": "http://your-server-address/api/send",
  "authentication": "genericCredentialType",
  "sendHeaders": true,
  "headerParameters": {
    "parameters": [
      {"name": "Content-Type", "value": "application/json"}
    ]
  },
  "sendBody": true,
  "bodyParameters": {
    "parameters": [
      {"name": "account_id", "value": "={{$json.account_id}}"},
      {"name": "number", "value": "={{$json.sender}}"},
      {"name": "message", "value": "Your reply message"}
    ]
  }
}
```

**Media reply via `/api/send-media`**:
```json
{
  "account_id": "={{$json.account_id}}",
  "number": "={{$json.sender}}",
  "media": {"url": "https://example.com/file.png"},
  "caption": "Optional caption"
}
```

## 📊 Database Schema

### Tables

1. **whatsapp_accounts**: Stores account information and status
2. **webhooks**: Stores webhook configurations for each account
3. **message_logs**: Stores all message activity and webhook delivery logs

### Key Fields

- Account status: `initializing`, `qr_ready`, `ready`, `disconnected`, `auth_failed`, `error`
- Message direction: `incoming`, `outgoing`, `webhook`, `webhook_incoming`
- Message status: `success`, `failed`, `pending`, `delivered`, `read`

### Views

- **active_accounts_summary**: Overview of active accounts with recent activity
- **webhook_delivery_stats**: Delivery statistics per webhook

### Functions

- `get_message_stats(account_uuid)`: Returns comprehensive message statistics
- `get_recent_messages(account_uuid, limit, offset)`: Paginated recent messages
- `cleanup_old_messages(days_to_keep)`: Data retention function
- `get_webhook_stats(webhook_uuid)`: Webhook delivery statistics

## 🔒 Security Features

- **Helmet.js**: Security headers (XSS, clickjacking protection)
- **Rate Limiting**: Per-endpoint rate limits
- **Password-protected dashboard**: Session-based authentication
- **Webhook secrets**: Secure webhook delivery
- **Input validation**: Joi schema validation on all inputs
- **Input sanitization**: Prevent XSS attacks
- **CORS protection**: Configurable CORS policies
- **Session integrity checks**: Verify session consistency
- **HTTP-only cookies**: Prevent XSS cookie theft
- **CSRF protection**: Session-based tokens

## 🔧 Configuration

### Customizing Phone Number Format

Edit the `formatPhoneNumber` function in `utils/whatsappManager.js`:

```javascript
// Default to India (+91)
if (cleaned.length < 10) {
  cleaned = '91' + cleaned; // Change this to your default country code
}
```

### Adding Custom Webhook Headers

Modify the webhook delivery in `utils/whatsappManager.js` → `deliverWebhook()` method.

### Adjusting Cache Settings

Configure in `.env`:
```env
CACHE_TTL=60000          # Cache time-to-live in ms
QUERY_CACHE_SIZE=1000    # Maximum cache entries
```

### Message Queue Configuration

Configure in `.env`:
```env
WA_MESSAGE_QUEUE_SIZE=20         # Max messages in queue per account
WA_MESSAGE_BATCH_SIZE=10         # Messages per database batch
WA_MESSAGE_BATCH_INTERVAL=5000   # Batch interval in ms
```

## 🐛 Troubleshooting

### Common Issues

1. **QR Code not appearing**
   - Wait a few seconds after creating account
   - Check browser console for errors
   - Ensure WhatsApp Web.js is properly initialized
   - Check logs in `logs/combined.log`

2. **Messages not sending**
   - Verify account is authenticated (status: "ready")
   - Check phone number format
   - Review console logs for errors
   - Check rate limiting is not triggered

3. **Webhook not receiving data**
   - Verify webhook URL is accessible
   - Check webhook is active
   - Monitor console logs for delivery status
   - Check webhook retry count in database

4. **Database connection issues**
   - Verify Supabase credentials in `.env`
   - Check network connectivity
   - Ensure database schema is properly set up
   - Check Supabase dashboard for errors

5. **High memory usage**
   - Check cache size configuration
   - Monitor message queue sizes via `/api/health`
   - Consider reducing batch sizes
   - Review logs for memory leaks

### Logs

Check the logs directory:
- `logs/combined.log`: All logs
- `logs/error.log`: Error logs only

Monitor health endpoint: `GET /api/health`

## 📈 Performance Tuning

### For High Volume Systems

1. **Increase batch sizes**:
   ```env
   WA_MESSAGE_BATCH_SIZE=50
   WA_MESSAGE_BATCH_INTERVAL=3000
   ```

2. **Adjust cache settings**:
   ```env
   CACHE_TTL=120000
   QUERY_CACHE_SIZE=2000
   ```

3. **Enable database partitioning**: See `supabase-schema.sql` comments

4. **Use connection pooling**: Already configured in database.js

5. **Monitor metrics**: Use `/api/health` endpoint

## 🚀 Deployment

### Deploy to Render

1. Connect your repository to Render
2. Create a new Web Service
3. Set environment variables
4. Deploy

### Deploy to Railway

1. Connect your repository to Railway
2. Add environment variables
3. Deploy automatically

### Deploy to Heroku

1. Create a Heroku app
2. Set environment variables
3. Deploy using Git

### Deploy to VPS/Cloud Server

1. Clone repository
2. Install Node.js and dependencies
3. Set environment variables
4. Use PM2 for process management:
   ```bash
   npm install -g pm2
   pm2 start index.js --name whatsapp-automation
   pm2 save
   pm2 startup
   ```

## 📝 Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| PORT | Server port | No | 3000 |
| NODE_ENV | Environment mode | No | development |
| DASHBOARD_PASSWORD | Dashboard password | Yes | - |
| DASHBOARD_USERNAME | Dashboard username | Yes | - |
| SESSION_SECRET | Session encryption key | Yes | - |
| SUPABASE_URL | Supabase project URL | Yes | - |
| SUPABASE_ANON_KEY | Supabase anonymous key | Yes | - |
| SUPABASE_SERVICE_ROLE_KEY | Supabase service role key | Yes | - |
| DEFAULT_WEBHOOK_URL | Optional default webhook | No | - |
| LOG_LEVEL | Logging level | No | info |
| RATE_LIMIT_WINDOW_MS | Rate limit window | No | 900000 |
| RATE_LIMIT_MAX_REQUESTS | Max requests per window | No | 100 |
| WA_MESSAGE_QUEUE_SIZE | Message queue size | No | 20 |
| WA_MESSAGE_BATCH_SIZE | Batch size for DB | No | 10 |
| WA_MESSAGE_BATCH_INTERVAL | Batch interval (ms) | No | 5000 |
| CACHE_TTL | Cache TTL (ms) | No | 60000 |
| QUERY_CACHE_SIZE | Max cache entries | No | 1000 |

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

If you encounter any issues:

1. Check the troubleshooting section
2. Review the logs in `logs/` directory
3. Verify your configuration
4. Check `/api/health` endpoint
5. Open an issue on GitHub

## 🔄 Updates & Maintenance

### Scheduled Maintenance

1. **Weekly**: Clear old message logs
   ```sql
   SELECT cleanup_old_messages(90); -- Keep last 90 days
   ```

2. **Monthly**: Vacuum database
   ```sql
   VACUUM ANALYZE whatsapp_accounts;
   VACUUM ANALYZE webhooks;
   VACUUM ANALYZE message_logs;
   ```

3. **As needed**: Clear cache via API or restart server

### Version Updates

```bash
npm update
npm audit fix
```

## ⚠️ Important Notes

- This application uses WhatsApp Web.js which is not officially supported by WhatsApp
- Use at your own risk and ensure compliance with WhatsApp's terms of service
- Always use strong passwords and secrets in production
- Regularly backup your Supabase database
- Monitor logs and metrics for issues

## 🎉 Acknowledgments

- WhatsApp Web.js team for the amazing library
- Supabase team for the excellent database platform
- All contributors and users of this project

---

**Made with ❤️ for automation enthusiasts**
