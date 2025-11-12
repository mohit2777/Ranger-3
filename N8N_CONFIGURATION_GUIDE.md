# n8n Configuration Guide for WhatsApp Dashboard

## 📋 Overview
This guide shows you how to integrate n8n with your WhatsApp automation dashboard to send messages via workflows.

---

## 🔗 Available API Endpoints

### 1. **Webhook Reply Endpoint** (Recommended for n8n)
**Best for:** Automated workflows, no session required

```
POST http://localhost:3000/api/webhook-reply
```

**Authentication:** Webhook Secret (not session-based)

---

## 🚀 Quick Setup: Send Message from n8n

### Step 1: Get Your Webhook Secret

1. Log in to your WhatsApp dashboard (http://localhost:3000)
2. Go to **Webhooks** section in the sidebar
3. Find or create a webhook for your account
4. **Copy the Webhook Secret** (the masked value - click the eye icon to reveal)
5. **Copy the Account ID** (UUID format)

### Step 2: Configure HTTP Request Node in n8n

#### Basic Configuration:

**HTTP Request Node Settings:**

```
┌─────────────────────────────────────────┐
│ Method:           POST                  │
│ URL:              http://localhost:3000/api/webhook-reply
│ Authentication:   None                  │
│ Content Type:     JSON                  │
└─────────────────────────────────────────┘
```

#### Request Body (JSON):

**For Text Messages:**
```json
{
  "account_id": "your-account-uuid-here",
  "number": "1234567890",
  "message": "Hello from n8n!",
  "webhook_secret": "your-webhook-secret-here"
}
```

**For Media Messages:**
```json
{
  "account_id": "your-account-uuid-here",
  "number": "1234567890",
  "message": "Check out this image!",
  "caption": "Check out this image!",
  "webhook_secret": "your-webhook-secret-here",
  "media": {
    "data": "base64-encoded-file-data",
    "mimetype": "image/jpeg",
    "filename": "photo.jpg"
  }
}
```

#### Headers (Optional but Recommended):
```json
{
  "Content-Type": "application/json",
  "User-Agent": "n8n"
}
```

---

## 📝 Detailed n8n Node Configuration

### Option 1: Using HTTP Request Node

1. **Add HTTP Request Node**
   - Drag "HTTP Request" node to canvas

2. **Configure Method & URL**
   - Method: `POST`
   - URL: `http://localhost:3000/api/webhook-reply`
   - Or if n8n is on Render: `http://YOUR_LOCAL_IP:3000/api/webhook-reply`

3. **Set Authentication**
   - Authentication: `None` (we use webhook secret in body)

4. **Configure Body**
   - Body Content Type: `JSON`
   - Specify Body: `Using JSON`
   - JSON Body:
     ```json
     {
       "account_id": "{{ $json.account_id }}",
       "number": "{{ $json.phone_number }}",
       "message": "{{ $json.message_text }}",
       "webhook_secret": "your-webhook-secret-here"
     }
     ```

5. **Add Headers (Optional)**
   - Add Header: `User-Agent` = `n8n`

### Option 2: Using Webhook + HTTP Request Flow

**Example Workflow:**

```
┌──────────┐    ┌─────────────┐    ┌──────────────┐
│ Webhook  │───▶│ Set/Function│───▶│ HTTP Request │
│ Trigger  │    │ Node        │    │ (Send WhatsApp)│
└──────────┘    └─────────────┘    └──────────────┘
```

**1. Webhook Trigger Node:**
- Method: `POST`
- Path: `/send-whatsapp`
- Expected data: `{ "to": "1234567890", "message": "Hi!" }`

**2. Function/Set Node:**
```javascript
// Transform incoming data
const accountId = "your-account-uuid";
const webhookSecret = "your-webhook-secret";

return {
  json: {
    account_id: accountId,
    number: $input.item.json.to,
    message: $input.item.json.message,
    webhook_secret: webhookSecret
  }
};
```

**3. HTTP Request Node:**
- Method: `POST`
- URL: `http://localhost:3000/api/webhook-reply`
- Body: `{{ $json }}`

---

## 🔢 Phone Number Formats Supported

Your dashboard accepts multiple phone number formats:

```javascript
"1234567890"           // ✅ 10-digit US number
"919876543210"         // ✅ With country code (India)
"+14155552671"         // ✅ With + symbol
"14155552671@c.us"     // ✅ WhatsApp format
"1234567890@c.us"      // ✅ WhatsApp format
```

**Best Practice:** Send just the numbers with country code: `919876543210`

---

## 📊 Response Format

### Success Response:
```json
{
  "status": "pending",
  "message": "Message queued for delivery"
}
```
*(n8n requests get immediate response, processing happens in background)*

### Error Responses:

**Invalid Webhook Secret:**
```json
{
  "error": "Invalid webhook secret"
}
```
*Status Code: 401*

**Missing Required Fields:**
```json
{
  "error": "Validation failed",
  "details": ["account_id is required", "number is required"]
}
```
*Status Code: 400*

**Account Not Found/Disconnected:**
```json
{
  "error": "Failed to send message",
  "message": "Account not found or not connected"
}
```
*Status Code: 500*

---

## 🎯 Complete n8n Workflow Examples

### Example 1: Simple Auto-Reply Bot

```
Webhook (POST /whatsapp-webhook)
  ↓
Function (Extract phone & message)
  ↓
HTTP Request (Send to WhatsApp API)
```

**Function Node Code:**
```javascript
// Get account details from environment or credentials
const ACCOUNT_ID = "your-account-uuid";
const WEBHOOK_SECRET = "your-webhook-secret";

// Extract incoming message data
const incomingPhone = $input.item.json.from;
const incomingMessage = $input.item.json.message;

// Prepare auto-reply
let replyMessage = "Thanks for your message!";

// Keyword detection
if (incomingMessage.toLowerCase().includes("help")) {
  replyMessage = "How can I help you? Reply with: INFO, SUPPORT, or SALES";
}

return {
  json: {
    account_id: ACCOUNT_ID,
    number: incomingPhone,
    message: replyMessage,
    webhook_secret: WEBHOOK_SECRET
  }
};
```

### Example 2: Schedule Daily Messages

```
Cron Trigger (Daily at 9 AM)
  ↓
Function (Prepare message list)
  ↓
Split In Batches
  ↓
HTTP Request (Send WhatsApp)
  ↓
Wait (2 seconds between messages)
```

**Function Node:**
```javascript
const ACCOUNT_ID = "your-account-uuid";
const WEBHOOK_SECRET = "your-webhook-secret";

const contacts = [
  { phone: "919876543210", name: "John" },
  { phone: "919876543211", name: "Jane" },
  { phone: "919876543212", name: "Bob" }
];

return contacts.map(contact => ({
  json: {
    account_id: ACCOUNT_ID,
    number: contact.phone,
    message: `Good morning ${contact.name}! Have a great day!`,
    webhook_secret: WEBHOOK_SECRET
  }
}));
```

### Example 3: Send Media Files

```
HTTP Request (Get image from URL)
  ↓
Function (Convert to base64)
  ↓
HTTP Request (Send to WhatsApp)
```

**Function Node:**
```javascript
const ACCOUNT_ID = "your-account-uuid";
const WEBHOOK_SECRET = "your-webhook-secret";

// Get binary data from previous node
const binaryData = $input.item.binary.data;
const base64Data = binaryData.data;
const mimeType = binaryData.mimeType;
const fileName = binaryData.fileName || "image.jpg";

return {
  json: {
    account_id: ACCOUNT_ID,
    number: "919876543210",
    caption: "Check out this image!",
    webhook_secret: WEBHOOK_SECRET,
    media: {
      data: base64Data,
      mimetype: mimeType,
      filename: fileName
    }
  }
};
```

---

## 🔧 Troubleshooting

### Issue: "Connection refused" or timeout

**Problem:** n8n on Render can't reach localhost:3000

**Solutions:**
1. **Use ngrok for testing:**
   ```bash
   ngrok http 3000
   ```
   Then use: `https://your-ngrok-url.ngrok.io/api/webhook-reply`

2. **Deploy your app to a public server**
   - Use Render, Railway, or Heroku
   - Update n8n URL to your public domain

3. **Run n8n locally instead of Render**
   ```bash
   npx n8n
   ```

### Issue: "Invalid webhook secret"

**Check:**
1. Webhook is active in dashboard
2. Secret matches exactly (no extra spaces)
3. Account ID is correct UUID format

### Issue: "Account not found or not connected"

**Check:**
1. WhatsApp account is connected (scan QR code)
2. Account status shows "Active" in dashboard
3. Account ID is correct

### Issue: Rate limiting (429 error)

**Solution:** Add delays between messages in n8n:
- Use "Wait" node between requests
- Recommended: 2-3 seconds between messages

---

## 🌐 Accessing from n8n on Render

Since your app runs on `localhost` and n8n is on Render (cloud), you have these options:

### Option 1: Use ngrok (Quick Testing)
```bash
# On your local machine
ngrok http 3000
```
Copy the https URL and use in n8n: `https://abc123.ngrok.io/api/webhook-reply`

### Option 2: Deploy Your App to Cloud
Deploy your WhatsApp dashboard to:
- Render: https://render.com
- Railway: https://railway.app
- Heroku: https://heroku.com

Then use: `https://your-app.onrender.com/api/webhook-reply`

### Option 3: Use Tailscale/ZeroTier (VPN)
Create a secure tunnel between your local machine and n8n cloud instance.

### Option 4: Run n8n Locally
```bash
npx n8n
# Access at: http://localhost:5678
```

---

## 📌 Best Practices

1. **Store Credentials Securely:**
   - Use n8n Credentials feature for webhook secrets
   - Don't hardcode secrets in workflow

2. **Handle Errors:**
   - Add "Error Trigger" node to catch failures
   - Log errors to a database or notification service

3. **Rate Limiting:**
   - Add 2-3 second delays between bulk messages
   - Use "Split In Batches" node for large contact lists

4. **Phone Number Validation:**
   - Always include country code
   - Remove special characters (+, -, spaces)

5. **Testing:**
   - Test with your own number first
   - Check dashboard logs for delivery status
   - Monitor webhook activity

---

## 📞 Support & Resources

- Dashboard Webhooks: http://localhost:3000 → Webhooks section
- n8n Documentation: https://docs.n8n.io
- WhatsApp Business API Limits: https://developers.facebook.com/docs/whatsapp

---

## 🎉 Quick Start Checklist

- [ ] Log in to WhatsApp dashboard
- [ ] Create/find account in Accounts section
- [ ] Copy Account ID (UUID)
- [ ] Go to Webhooks section
- [ ] Create webhook for that account
- [ ] Copy Webhook Secret
- [ ] Open n8n workflow
- [ ] Add HTTP Request node
- [ ] Configure POST to `/api/webhook-reply`
- [ ] Add JSON body with account_id, number, message, webhook_secret
- [ ] Test with your phone number
- [ ] Check dashboard for message delivery

---

**Need Help?** Check the console logs in your terminal running the app for detailed error messages.
