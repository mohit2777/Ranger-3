# 🔗 n8n HTTP Request Configuration Guide

## Overview
This guide shows you how to configure n8n (or any HTTP automation tool) to send WhatsApp messages through your dashboard.

---

## 📋 Prerequisites

1. **Get Your Account ID**: 
   - Login to your dashboard at `http://localhost:3000`
   - Go to **Accounts** section
   - Copy the **UUID** of the account you want to use

2. **Get Your API Key (Webhook Secret)**:
   - Go to **Webhooks** section in the dashboard
   - Create a webhook for your account (if not exists)
   - Copy the **Webhook Secret** - this is your API key

---

## 🚀 Method 1: Simple API (Recommended for n8n)

### **Endpoint:** `POST /api/v1/send-message`

### **Authentication:**
- **Header:** `X-API-Key: your-webhook-secret`
- **OR Query Param:** `?api_key=your-webhook-secret`

### **n8n HTTP Request Node Configuration:**

```
Node Type: HTTP Request
Method: POST
URL: http://localhost:3000/api/v1/send-message

Authentication: None (we use custom header)

Headers:
  - Name: X-API-Key
  - Value: your-webhook-secret-here
  - Name: Content-Type
  - Value: application/json

Body:
  - Content Type: JSON
```

### **Example 1: Send Text Message**

```json
{
  "account_id": "550e8400-e29b-41d4-a716-446655440000",
  "number": "1234567890",
  "message": "Hello from n8n! This is a test message."
}
```

### **Example 2: Send Text with Variables**

```json
{
  "account_id": "{{$node["Previous Node"].json["account_id"]}}",
  "number": "{{$node["Previous Node"].json["phone"]}}",
  "message": "Hi {{$node["Previous Node"].json["name"]}}, your order #{{$node["Previous Node"].json["order_id"]}} is ready!"
}
```

### **Example 3: Send Media (Image/PDF/Video)**

```json
{
  "account_id": "550e8400-e29b-41d4-a716-446655440000",
  "number": "1234567890",
  "caption": "Here's your invoice",
  "media": {
    "data": "base64-encoded-file-data-here",
    "mimetype": "application/pdf",
    "filename": "invoice.pdf"
  }
}
```

### **Response (Success):**

```json
{
  "success": true,
  "data": {
    "success": true,
    "messageId": "3EB0XXXXX",
    "timestamp": 1699747200
  },
  "timestamp": "2025-11-11T12:00:00.000Z"
}
```

### **Response (Error):**

```json
{
  "success": false,
  "error": "Invalid API key or account_id"
}
```

---

## 🔄 Method 2: Webhook Reply (Alternative)

### **Endpoint:** `POST /api/webhook-reply`

This method is designed for auto-reply workflows where your dashboard sends a webhook to n8n, and n8n sends a reply back.

### **n8n Configuration:**

```
Method: POST
URL: http://localhost:3000/api/webhook-reply

Body (JSON):
{
  "account_id": "550e8400-e29b-41d4-a716-446655440000",
  "number": "1234567890",
  "message": "Thanks for your message!",
  "webhook_secret": "your-webhook-secret-here"
}
```

---

## 🎯 Complete n8n Workflow Examples

### **Example 1: Simple Message Sender**

1. **Manual Trigger** or **Webhook** node
2. **HTTP Request** node:
   ```
   Method: POST
   URL: http://localhost:3000/api/v1/send-message
   Headers: X-API-Key = your-secret
   Body:
   {
     "account_id": "YOUR-ACCOUNT-UUID",
     "number": "1234567890",
     "message": "Hello from automation!"
   }
   ```

### **Example 2: Auto-Reply Bot**

```
1. Webhook Node (receives message from dashboard)
   └── URL: https://your-n8n.com/webhook/whatsapp

2. Function Node (process incoming message)
   └── Code:
       const incomingMsg = $input.item.json.message.body;
       const from = $input.item.json.message.from;
       
       let reply = "I don't understand";
       if (incomingMsg.toLowerCase().includes("hello")) {
         reply = "Hi there! How can I help?";
       } else if (incomingMsg.toLowerCase().includes("price")) {
         reply = "Our prices start at $99";
       }
       
       return {
         json: {
           account_id: $input.item.json.account_id,
           number: from,
           message: reply
         }
       };

3. HTTP Request Node (send reply)
   └── Method: POST
   └── URL: http://localhost:3000/api/v1/send-message
   └── Headers: X-API-Key = your-secret
   └── Body: {{$json}}
```

### **Example 3: Bulk Message Sender (CSV Import)**

```
1. Google Sheets / CSV Node (read contacts)

2. Loop Over Items

3. HTTP Request Node (inside loop)
   └── URL: http://localhost:3000/api/v1/send-message
   └── Headers: X-API-Key = your-secret
   └── Body:
   {
     "account_id": "YOUR-ACCOUNT-UUID",
     "number": "{{$json.phone}}",
     "message": "Hi {{$json.name}}, {{$json.custom_message}}"
   }

4. Wait Node (5 seconds delay to avoid spam)

5. Next Loop Iteration
```

### **Example 4: Send Invoice via WhatsApp**

```
1. Webhook Trigger (order completed)

2. HTTP Request - Download Invoice PDF
   └── URL: {{$json.invoice_url}}
   └── Response Format: File

3. Function Node - Convert to Base64
   └── Code:
       const buffer = await $input.item.binary.data;
       const base64 = buffer.toString('base64');
       
       return {
         json: {
           account_id: "YOUR-ACCOUNT-UUID",
           number: $input.item.json.customer_phone,
           caption: "Invoice for Order #" + $input.item.json.order_id,
           media: {
             data: base64,
             mimetype: "application/pdf",
             filename: "invoice.pdf"
           }
         }
       };

4. HTTP Request - Send to WhatsApp
   └── Method: POST
   └── URL: http://localhost:3000/api/v1/send-message
   └── Headers: X-API-Key = your-secret
   └── Body: {{$json}}
```

---

## 🔒 Security Best Practices

1. **Use HTTPS in Production**: Replace `http://localhost:3000` with `https://your-domain.com`

2. **Keep API Keys Secret**: 
   - Store in n8n credentials
   - Never commit to version control
   - Rotate regularly

3. **Rate Limiting**: 
   - Built-in: 10 requests per minute per IP
   - Add delays in bulk workflows

4. **Validate Phone Numbers**: 
   - Supports formats: `1234567890`, `+11234567890`, `1234567890@c.us`
   - Auto-formats country codes

---

## 📞 Phone Number Format Support

Your API accepts multiple formats:

```javascript
// All these work:
"1234567890"           // 10-digit US number
"+11234567890"         // With country code
"919876543210"         // International (India example)
"+919876543210"        // With + prefix
"1234567890@c.us"      // WhatsApp format
```

---

## 🐛 Troubleshooting

### **Error: "Invalid API key"**
- ✅ Check webhook secret is correct
- ✅ Ensure webhook is **Active** in dashboard
- ✅ Verify account_id matches the webhook's account

### **Error: "account_id and number are required"**
- ✅ Check JSON body has both fields
- ✅ Verify Content-Type: application/json header

### **Error: "Failed to send message"**
- ✅ Check WhatsApp account is connected (QR code scanned)
- ✅ Verify phone number format
- ✅ Check account status in dashboard

### **n8n can't reach localhost**
If n8n is on Render/cloud:
1. Deploy your dashboard to a public server
2. Use ngrok for testing: `ngrok http 3000`
3. Update URL to: `https://your-ngrok-url.ngrok.io/api/v1/send-message`

---

## 📊 Testing with curl

**Test Text Message:**
```bash
curl -X POST http://localhost:3000/api/v1/send-message \
  -H "X-API-Key: your-webhook-secret" \
  -H "Content-Type: application/json" \
  -d '{
    "account_id": "your-account-uuid",
    "number": "1234567890",
    "message": "Test from curl!"
  }'
```

**Test with Query Param:**
```bash
curl -X POST "http://localhost:3000/api/v1/send-message?api_key=your-secret" \
  -H "Content-Type: application/json" \
  -d '{
    "account_id": "your-account-uuid",
    "number": "1234567890",
    "message": "Test from curl!"
  }'
```

---

## 🌐 Postman Collection

Import this into Postman:

```json
{
  "info": {
    "name": "WhatsApp Dashboard API",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [
    {
      "name": "Send Text Message",
      "request": {
        "method": "POST",
        "header": [
          {
            "key": "X-API-Key",
            "value": "{{api_key}}"
          },
          {
            "key": "Content-Type",
            "value": "application/json"
          }
        ],
        "body": {
          "mode": "raw",
          "raw": "{\n  \"account_id\": \"{{account_id}}\",\n  \"number\": \"1234567890\",\n  \"message\": \"Hello from Postman!\"\n}"
        },
        "url": {
          "raw": "http://localhost:3000/api/v1/send-message",
          "protocol": "http",
          "host": ["localhost"],
          "port": "3000",
          "path": ["api", "v1", "send-message"]
        }
      }
    }
  ],
  "variable": [
    {
      "key": "api_key",
      "value": "your-webhook-secret"
    },
    {
      "key": "account_id",
      "value": "your-account-uuid"
    }
  ]
}
```

---

## 🎓 Quick Start Checklist

- [ ] Login to dashboard (`http://localhost:3000`)
- [ ] Create WhatsApp account and scan QR code
- [ ] Copy Account UUID from Accounts page
- [ ] Create webhook in Webhooks section
- [ ] Copy Webhook Secret (this is your API key)
- [ ] Open n8n workflow
- [ ] Add HTTP Request node
- [ ] Configure POST to `/api/v1/send-message`
- [ ] Add header: `X-API-Key: your-secret`
- [ ] Add JSON body with account_id, number, message
- [ ] Test execution!

---

## 💡 Need Help?

- Check dashboard logs: `npm run dev` output
- Check browser console (F12) for errors
- Verify webhook is active in dashboard
- Test with curl first before n8n
- Ensure WhatsApp account shows "Connected" status

---

**Happy Automating! 🚀**
