# 🚀 Render.com Deployment Guide

## Problem: Rate Limiting on Render

**Issue:** Your dashboard makes multiple API calls on load, and Render's IP gets rate-limited quickly.

**Solution:** Updated rate limits + proper environment variables

---

## 📋 Updated Rate Limits

The code has been updated with production-ready rate limits:

| Endpoint Type | Old Limit | New Limit | Window |
|--------------|-----------|-----------|--------|
| General API | 100 req/15min | **1000 req/15min** | 15 minutes |
| Message Sending | 30 req/min | **60 req/min** | 1 minute |
| Account Operations | 10 req/hour | **50 req/hour** | 1 hour |
| Webhook Operations | 20 req/hour | **20 req/hour** | 1 hour |

**Plus:** Authenticated dashboard requests (accounts, messages, stats) now **skip rate limiting** entirely!

---

## 🔧 Render Environment Variables

### Required Variables:

Add these in your Render dashboard under **Environment** section:

```bash
# Server
NODE_ENV=production
PORT=3000

# Authentication
DASHBOARD_USERNAME=admin
DASHBOARD_PASSWORD=your-secure-password-here

# Session (IMPORTANT: Generate a random string)
SESSION_SECRET=your-random-secret-key-at-least-32-chars-long

# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Rate Limiting (UPDATED)
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=1000

# Logging
LOG_LEVEL=info
```

### How to Generate SESSION_SECRET:

**Option 1: PowerShell**
```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object {[char]$_})
```

**Option 2: Node.js**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Option 3: Online**
https://www.grc.com/passwords.htm (Use "63 random alpha-numeric characters")

---

## 🚀 Deployment Steps on Render

### 1. Create New Web Service

1. Go to https://render.com/dashboard
2. Click **New +** → **Web Service**
3. Connect your GitHub/GitLab repository
4. Or use **Deploy from Git URL** if repo is public

### 2. Configure Build Settings

```
Name: whatsapp-automation
Region: Choose closest to you
Branch: main (or master)
Root Directory: (leave blank if in root)
Runtime: Node
Build Command: npm install
Start Command: node index.js
```

### 3. Add Environment Variables

Click **Environment** tab and add all variables listed above.

**Critical Variables:**
- `SESSION_SECRET` - Must be set or sessions won't work
- `RATE_LIMIT_MAX_REQUESTS=1000` - Prevents rate limiting
- All Supabase credentials

### 4. Configure Health Check (Optional but Recommended)

```
Health Check Path: /
```

### 5. Deploy

1. Click **Create Web Service**
2. Wait for build to complete (~2-5 minutes)
3. Access your app at: `https://your-app-name.onrender.com`

---

## 🔍 Troubleshooting on Render

### Issue: Accounts not loading

**Check logs for:**
- ✅ "Rate limit exceeded" → Fixed with new limits
- ❌ "Database connection error" → Check Supabase credentials
- ❌ "Session error" → Add SESSION_SECRET env var

**Solution:**
```bash
# Add to Render environment variables
RATE_LIMIT_MAX_REQUESTS=1000
```

### Issue: Session keeps logging out

**Cause:** Missing or weak SESSION_SECRET

**Solution:**
```bash
# Generate strong secret
SESSION_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6
```

### Issue: WhatsApp QR codes not generating

**Cause:** File system is ephemeral on Render (files deleted on restart)

**Solution:** 
- QR codes are stored in memory, not filesystem
- Use Socket.IO to display QR codes (already implemented)
- Don't rely on persistent file storage

### Issue: Accounts disconnect after deployment

**Cause:** Render restarts service, WhatsApp sessions lost

**Solutions:**
1. **Keep accounts connected:** Use Render's persistent disk (paid feature)
2. **Database sessions:** Store session data in Supabase (requires code changes)
3. **Manual reconnect:** Users scan QR code again after restarts

### Issue: High memory usage

**Cause:** Multiple WhatsApp clients running

**Solution:**
- Limit accounts to 3-5 per instance
- Use Render's memory monitoring
- Upgrade to larger instance if needed

---

## 📊 Render Free Tier Limitations

⚠️ **Important Render Free Tier Constraints:**

1. **Sleeps after 15 minutes of inactivity**
   - First request takes ~30 seconds to wake up
   - WhatsApp connections will disconnect

2. **750 hours/month** 
   - ~31 days if always running
   - Not enough if you have multiple services

3. **No persistent disk**
   - WhatsApp session data lost on restart
   - Use database for persistence

4. **Limited resources**
   - 512 MB RAM
   - 0.1 CPU
   - May struggle with 5+ WhatsApp accounts

### Solutions:

**Option 1: Upgrade to Paid Tier ($7/month)**
- No sleep
- Always-on service
- Better resources
- Persistent disk available

**Option 2: Use Multiple Free Services**
- Split accounts across multiple Render apps
- Each gets 750 hours/month

**Option 3: Keep Service Awake**
Use a service like UptimeRobot or Cron-Job.org to ping your app every 10 minutes:
```
Ping URL: https://your-app.onrender.com
Interval: Every 10 minutes
```

---

## 🔒 Security Best Practices

### 1. Strong Credentials
```bash
# Don't use default passwords!
DASHBOARD_PASSWORD=SuperSecurePassword123!@#
```

### 2. Secure Session Secret
```bash
# At least 32 random characters
SESSION_SECRET=8f7a6e5d4c3b2a1098765432109876543210
```

### 3. Enable HTTPS (Automatic on Render)
Render provides free SSL certificates automatically.

### 4. Environment Variables Only
Never hardcode secrets in code - always use environment variables.

### 5. Regular Updates
```bash
npm update
npm audit fix
```

---

## 🌐 Custom Domain (Optional)

### Free Subdomain:
Your app gets: `https://your-app-name.onrender.com`

### Custom Domain ($0 with paid plan):
1. Go to your service → **Settings**
2. Click **Add Custom Domain**
3. Add your domain: `whatsapp.yourdomain.com`
4. Update DNS records at your domain provider:
   ```
   Type: CNAME
   Name: whatsapp
   Value: your-app-name.onrender.com
   ```
5. Wait for SSL certificate (automatic, ~5 minutes)

---

## 📈 Monitoring Your App

### Render Dashboard:
- **Logs:** Real-time application logs
- **Metrics:** CPU, Memory, Request count
- **Events:** Deployments, restarts, errors

### Application Logs:
Access via Render dashboard → Your Service → **Logs** tab

**Look for:**
```
✅ [info]: Server started on port 3000
✅ [info]: Database connected successfully
✅ [info]: QR code generated for account ...
❌ [error]: Database connection error
❌ [warn]: Rate limit exceeded
```

---

## 🔄 Redeploying After Changes

### Auto-Deploy (Recommended):
1. Push changes to your GitHub repo
2. Render automatically detects and redeploys
3. Wait 2-5 minutes for build

### Manual Deploy:
1. Go to Render dashboard
2. Click **Manual Deploy** → **Deploy latest commit**

### Clear Build Cache (if issues):
1. Go to **Settings**
2. Scroll to **Build & Deploy**
3. Click **Clear build cache & deploy**

---

## 📝 Post-Deployment Checklist

After deploying, verify:

- [ ] App loads at `https://your-app.onrender.com`
- [ ] Login works with your credentials
- [ ] Dashboard displays without rate limit errors
- [ ] Can create WhatsApp account
- [ ] QR code generates and displays
- [ ] Can scan QR code and connect account
- [ ] Can send test message
- [ ] Webhooks can be created
- [ ] Charts display in Analytics section
- [ ] No errors in Render logs

---

## 🆘 Common Render Errors

### Build Failed: "Module not found"
```bash
# Solution: Check package.json dependencies
npm install
npm start  # Test locally first
```

### Start Failed: "Port already in use"
```bash
# Solution: Use environment variable
const PORT = process.env.PORT || 3000;
```

### Runtime Error: "Cannot read property of undefined"
```bash
# Solution: Check environment variables are set
console.log(process.env.SUPABASE_URL);  # Should not be undefined
```

---

## 💡 Performance Tips

1. **Enable Compression:** ✅ Already enabled in your code
2. **Use Caching:** ✅ Already implemented (30-second TTL)
3. **Optimize Images:** Convert to WebP, use compression
4. **Minimize Requests:** Batch API calls where possible
5. **Use CDN:** For static assets (Chart.js now local)

---

## 🔗 Useful Links

- Render Dashboard: https://dashboard.render.com
- Render Docs: https://render.com/docs
- Status Page: https://status.render.com
- Support: support@render.com

---

## 📞 Need Help?

Check the logs first:
```
Render Dashboard → Your Service → Logs
```

Common log locations:
- Startup: First 20 lines
- Errors: Search for "[error]"
- Rate limits: Search for "Rate limit exceeded"

---

## ✅ Success!

Your app should now be running on Render without rate limiting issues!

**Access your dashboard:**
```
https://your-app-name.onrender.com
```

**Login with:**
- Username: `admin` (or your DASHBOARD_USERNAME)
- Password: Your DASHBOARD_PASSWORD

**For n8n integration:**
Update the webhook URL to:
```
https://your-app-name.onrender.com/api/webhook-reply
```

🎉 **You're all set!**
