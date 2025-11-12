// Initialize Socket.IO
const socket = io();

// Global State
let accounts = [];
let webhooks = [];
let activities = [];

// Initialize on page load
document.addEventListener('DOMContentLoaded', function() {
    console.log('Dashboard initializing...');
    
    // Check authentication
    checkAuth();
    
    // Setup Socket.IO listeners first
    setupSocketListeners();
    
    // Setup event listeners
    try {
        setupEventListeners();
    } catch (error) {
        console.error('Error setting up event listeners:', error);
    }
    
    // Load initial data with slight delay for session validation
    setTimeout(() => {
        loadStats().then(() => {
            // Create charts after initial stats load
            setTimeout(createAnalyticsCharts, 500);
        });
        loadAccounts();
        loadActivities();
    }, 300);
    
    // Setup particle animation
    createParticles();
    
    // Set active nav
    setActiveNav();
    
    console.log('Dashboard initialized successfully');
});

// Authentication Check
function checkAuth() {
    // Session-based authentication - the server will redirect if not authenticated
    // Just check if we have localStorage flag for better UX
    const authenticated = localStorage.getItem('authenticated');
    if (!authenticated) {
        window.location.href = '/login.html';
        return;
    }
}

// Setup Socket.IO Listeners
function setupSocketListeners() {
    socket.on('connect', () => {
        console.log('Connected to server');
        showAlert('Connected to server', 'success');
    });

    socket.on('disconnect', () => {
        console.log('Disconnected from server');
        showAlert('Disconnected from server', 'warning');
    });

    socket.on('qr', (data) => {
        console.log('QR Code received for account:', data.accountId);
        displayQRCode(data.accountId, data.qr);
    });

    socket.on('authenticated', (data) => {
        console.log('Account authenticated:', data.accountId);
        showAlert(`Account ${data.accountId} authenticated successfully!`, 'success');
        loadAccounts();
        loadStats();
    });

    socket.on('ready', (data) => {
        console.log('Account ready:', data.accountId);
        showAlert(`Account ${data.accountId} is ready!`, 'success');
        loadAccounts();
        loadStats();
    });

    socket.on('disconnected', (data) => {
        console.log('Account disconnected:', data.accountId);
        showAlert(`Account ${data.accountId} disconnected`, 'warning');
        loadAccounts();
        loadStats();
    });

    socket.on('message', (data) => {
        console.log('Message received:', data);
        addActivityItem(data);
        loadStats();
    });
}

// Setup Event Listeners
function setupEventListeners() {
    // Navigation
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const view = link.getAttribute('data-view');
            
            // Update active state
            document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            
            // Update page title
            const pageTitle = document.querySelector('.page-title');
            const viewTitles = {
                'dashboard': 'Dashboard',
                'accounts': 'Accounts',
                'webhooks': 'Webhooks',
                'messages': 'Messages',
                'analytics': 'Analytics'
            };
            if (pageTitle) {
                pageTitle.textContent = viewTitles[view] || 'Dashboard';
            }
            
            console.log('Navigating to:', view);
            
            // Get main content container
            const mainContent = document.getElementById('mainContent');
            
            // For webhooks and messages, we replace the entire content
            // For others, we show/hide existing elements
            if (view === 'webhooks') {
                showWebhooksView();
                return;
            }
            
            if (view === 'messages') {
                showMessagesView();
                return;
            }
            
            // For dashboard, accounts, and analytics - restore original view if needed
            const statsGrid = document.getElementById('statsGrid');
            if (!statsGrid) {
                // Content was replaced, need to reload page or restore
                location.reload();
                return;
            }
            
            // Show/hide content based on view
            const accountsSection = document.querySelector('.table-card');
            const recentActivity = document.querySelector('.cyber-card:has(#recentMessages)');
            
            // Hide all by default
            if (statsGrid) statsGrid.style.display = 'none';
            if (accountsSection) accountsSection.style.display = 'none';
            if (recentActivity) recentActivity.style.display = 'none';
            
            switch(view) {
                case 'dashboard':
                    // Show everything
                    if (statsGrid) statsGrid.style.display = 'grid';
                    if (accountsSection) accountsSection.style.display = 'block';
                    if (recentActivity) recentActivity.style.display = 'block';
                    loadStats().then(() => {
                        // Create charts after stats are loaded
                        setTimeout(createAnalyticsCharts, 500);
                    });
                    loadAccounts();
                    loadActivities();
                    break;
                    
                case 'accounts':
                    // Show only accounts
                    if (accountsSection) accountsSection.style.display = 'block';
                    loadAccounts();
                    break;
                    
                case 'analytics':
                    // Show only analytics
                    if (statsGrid) {
                        statsGrid.style.display = 'grid';
                        loadStats().then(() => {
                            // Create charts after stats are loaded
                            setTimeout(createAnalyticsCharts, 500);
                        });
                    }
                    break;
            }
        });
    });

    // Create Account Button
    const createAccountBtn = document.getElementById('createAccountBtn');
    if (createAccountBtn) {
        createAccountBtn.addEventListener('click', () => {
            console.log('Create Account button clicked');
            openModal('createAccountModal');
        });
    } else {
        console.error('createAccountBtn not found');
    }

    // Create Account Form
    const createAccountForm = document.getElementById('createAccountForm');
    if (createAccountForm) {
        createAccountForm.addEventListener('submit', handleCreateAccount);
    }

    // Send Message Button
    const sendMessageBtn = document.getElementById('sendMessageBtn');
    if (sendMessageBtn) {
        sendMessageBtn.addEventListener('click', () => {
            console.log('Send Message button clicked');
            openModal('sendMessageModal');
        });
    } else {
        console.error('sendMessageBtn not found');
    }

    // Send Message Form
    const sendMessageForm = document.getElementById('sendMessageForm');
    if (sendMessageForm) {
        console.log('Send message form found, attaching handler');
        sendMessageForm.addEventListener('submit', handleSendMessage);
    } else {
        console.error('sendMessageForm not found!');
    }

    // Account Search
    const accountSearch = document.getElementById('accountSearch');
    const clearSearch = document.getElementById('clearSearch');
    
    if (accountSearch) {
        accountSearch.addEventListener('input', (e) => {
            const searchTerm = e.target.value.toLowerCase().trim();
            
            // Show/hide clear button
            if (clearSearch) {
                clearSearch.style.display = searchTerm ? 'block' : 'none';
            }
            
            filterAccounts(searchTerm);
        });
    }
    
    if (clearSearch) {
        clearSearch.addEventListener('click', () => {
            if (accountSearch) {
                accountSearch.value = '';
                clearSearch.style.display = 'none';
                filterAccounts('');
            }
        });
    }

    // Close Modal Buttons - using delegation for dynamically added modals
    document.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-close') || 
            e.target.classList.contains('modal-close') ||
            e.target.closest('.btn-close') ||
            e.target.closest('.modal-close')) {
            const modal = e.target.closest('.modal');
            if (modal) closeModal(modal.id);
        }
        
        // Modal backdrop click
        if (e.target.classList.contains('modal-backdrop')) {
            const modal = e.target.closest('.modal');
            if (modal) closeModal(modal.id);
        }
    });

    // Create Webhook Form
    const createWebhookForm = document.getElementById('createWebhookForm');
    if (createWebhookForm) {
        createWebhookForm.addEventListener('submit', handleCreateWebhook);
    }

    // Add Webhook Button
    document.addEventListener('click', (e) => {
        if (e.target.closest('#addWebhookBtn')) {
            const accountId = document.getElementById('webhookAccountId').value;
            if (accountId) {
                document.getElementById('newWebhookAccountId').value = accountId;
                closeModal('webhooksModal');
                openModal('createWebhookModal');
            }
        }
    });

    // Media toggle for send message
    const sendMediaToggle = document.getElementById('sendMediaToggle');
    if (sendMediaToggle) {
        sendMediaToggle.addEventListener('change', (e) => {
            const mediaInputs = document.getElementById('mediaInputs');
            if (mediaInputs) {
                mediaInputs.style.display = e.target.checked ? 'block' : 'none';
            }
        });
    }

    // Search
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', handleSearch);
    }

    // Logout
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', handleLogout);
    } else {
        console.error('logoutBtn not found');
    }

    // Event delegation for table action buttons
    document.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
            const action = actionBtn.getAttribute('data-action');
            const accountId = actionBtn.getAttribute('data-account-id');
            const webhookId = actionBtn.getAttribute('data-webhook-id');
            
            console.log('Action button clicked:', action, accountId);
            
            switch(action) {
                case 'show-qr':
                    showQRCode(accountId);
                    break;
                case 'reconnect':
                    reconnectAccount(accountId);
                    break;
                case 'webhooks':
                    openWebhookModal(accountId);
                    break;
                case 'delete':
                    deleteAccount(accountId);
                    break;
                case 'delete-webhook':
                    deleteWebhook(webhookId, accountId);
                    break;
            }
        }
    });
}

// Load Statistics
async function loadStats() {
    try {
        const response = await fetch('/api/accounts', {
            credentials: 'include'
        });

        if (!response.ok) {
            console.warn('Stats load failed, user may not be authenticated yet');
            return;
        }

        const data = await response.json();
        accounts = data;

        // Count statistics
        const totalAccounts = accounts.length;
        const activeAccounts = accounts.filter(acc => acc.status === 'ready').length;
        
        console.log('Stats - Total:', totalAccounts, 'Active:', activeAccounts);
        
        // Update UI using data-stat attributes
        const totalAccountsEl = document.querySelector('[data-stat="totalAccounts"]');
        const activeAccountsEl = document.querySelector('[data-stat="activeAccounts"]');
        const totalMessagesEl = document.querySelector('[data-stat="totalMessages"]');
        const successRateEl = document.querySelector('[data-stat="successRate"]');
        
        if (totalAccountsEl) totalAccountsEl.textContent = totalAccounts;
        if (activeAccountsEl) activeAccountsEl.textContent = activeAccounts;

        // Get message stats
        const stats = await getMessageStats();
        console.log('Message stats:', stats);
        if (totalMessagesEl) totalMessagesEl.textContent = stats.total || 0;
        if (successRateEl) successRateEl.textContent = stats.successRate || '100%';

    } catch (error) {
        console.error('Error loading stats:', error);
        // Don't show alert on initial load failure
        console.warn('Statistics will load after authentication');
    }
}

// Load Accounts
async function loadAccounts() {
    try {
        const response = await fetch('/api/accounts', {
            credentials: 'include'
        });

        if (!response.ok) throw new Error('Failed to fetch accounts');

        const data = await response.json();
        accounts = data;
        
        console.log('Loaded accounts:', accounts);

        renderAccountsTable();

    } catch (error) {
        console.error('Error loading accounts:', error);
        showAlert('Failed to load accounts', 'error');
    }
}

// Render Accounts Table
function renderAccountsTable() {
    const tbody = document.getElementById('accountsTableBody');
    
    if (accounts.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center">
                    <div class="empty-state">
                        <i class="fas fa-inbox"></i>
                        <p>No accounts yet. Create your first account!</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    // Log first account to debug description
    if (accounts.length > 0) {
        console.log('First account details:', {
            name: accounts[0].name,
            description: accounts[0].description,
            hasDescription: !!accounts[0].description
        });
    }

    tbody.innerHTML = accounts.map(account => {
        // Escape HTML in description to prevent issues
        const description = account.description || '';
        const escapedDescription = description.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        
        return `
        <tr>
            <td>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div style="width: 40px; height: 40px; border-radius: 50%; background: linear-gradient(135deg, var(--primary), var(--secondary)); display: flex; align-items: center; justify-content: center; font-weight: bold;">
                        ${account.name ? account.name.charAt(0).toUpperCase() : 'W'}
                    </div>
                    <div style="flex: 1;">
                        <div style="font-weight: 600;">${account.name || 'Unnamed'}</div>
                        ${escapedDescription ? `<div style="font-size: 11px; color: var(--text-secondary); margin-top: 3px; line-height: 1.4;">${escapedDescription}</div>` : ''}
                        <div style="font-size: 12px; color: var(--text-secondary); margin-top: 3px;">${account.phone_number || 'Not connected'}</div>
                    </div>
                </div>
            </td>
            <td><span style="font-family: monospace; font-size: 10px; word-break: break-all;">${account.id || account.account_id}</span></td>
            <td>
                <span class="status-badge ${account.status}">
                    <span class="status-indicator"></span>
                    ${account.status}
                </span>
            </td>
            <td>${formatDate(account.created_at)}</td>
            <td>
                <div class="action-buttons">
                    <button class="btn-action" data-action="show-qr" data-account-id="${account.id || account.account_id}" title="Show QR Code">
                        <i class="fas fa-qrcode"></i>
                    </button>
                    ${account.status !== 'ready' ? `
                        <button class="btn-action" data-action="reconnect" data-account-id="${account.id || account.account_id}" title="Reconnect">
                            <i class="fas fa-sync-alt"></i>
                        </button>
                    ` : ''}
                    <button class="btn-action" data-action="webhooks" data-account-id="${account.id || account.account_id}" title="Manage Webhooks">
                        <i class="fas fa-plug"></i>
                    </button>
                    <button class="btn-action danger" data-action="delete" data-account-id="${account.id || account.account_id}" title="Delete Account">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        </tr>
    `;
    }).join('');
}

// Filter Accounts
function filterAccounts(searchTerm) {
    const tbody = document.getElementById('accountsTableBody');
    
    if (!searchTerm) {
        // If search is empty, show all accounts
        renderAccountsTable();
        return;
    }
    
    // Filter accounts by name, description, phone number, or account ID
    const filteredAccounts = accounts.filter(account => {
        const name = (account.name || '').toLowerCase();
        const description = (account.description || '').toLowerCase();
        const phoneNumber = (account.phone_number || '').toLowerCase();
        const accountId = (account.id || account.account_id || '').toLowerCase();
        
        return name.includes(searchTerm) || 
               description.includes(searchTerm) || 
               phoneNumber.includes(searchTerm) ||
               accountId.includes(searchTerm);
    });
    
    console.log('Filtered accounts:', filteredAccounts.length, 'out of', accounts.length);
    
    if (filteredAccounts.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center">
                    <div class="empty-state">
                        <i class="fas fa-search"></i>
                        <p>No accounts found matching "${searchTerm}"</p>
                        <p style="font-size: 12px; color: var(--text-secondary); margin-top: 10px;">Try searching by name, description, phone number, or account ID</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }
    
    // Render filtered accounts with highlighting
    tbody.innerHTML = filteredAccounts.map(account => {
        const escapedDescription = (account.description || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        
        // Highlight matching text
        const highlightText = (text) => {
            if (!text) return '';
            const regex = new RegExp(`(${searchTerm})`, 'gi');
            return text.replace(regex, '<mark style="background: rgba(0,243,255,0.3); color: var(--primary); padding: 2px 4px; border-radius: 3px;">$1</mark>');
        };
        
        const highlightedName = highlightText(account.name || 'Unnamed');
        const highlightedDescription = highlightText(escapedDescription);
        const highlightedPhone = highlightText(account.phone_number || 'Not connected');
        
        return `
        <tr>
            <td>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div style="width: 40px; height: 40px; border-radius: 50%; background: linear-gradient(135deg, var(--primary), var(--secondary)); display: flex; align-items: center; justify-content: center; font-weight: bold;">
                        ${account.name ? account.name.charAt(0).toUpperCase() : 'W'}
                    </div>
                    <div style="flex: 1;">
                        <div style="font-weight: 600;">${highlightedName}</div>
                        ${escapedDescription ? `<div style="font-size: 11px; color: var(--text-secondary); margin-top: 3px; line-height: 1.4;">${highlightedDescription}</div>` : ''}
                        <div style="font-size: 12px; color: var(--text-secondary); margin-top: 3px;">${highlightedPhone}</div>
                    </div>
                </div>
            </td>
            <td><span style="font-family: monospace; font-size: 10px; word-break: break-all;">${account.id || account.account_id}</span></td>
            <td>
                <span class="status-badge ${account.status}">
                    <span class="status-indicator"></span>
                    ${account.status}
                </span>
            </td>
            <td>${formatDate(account.created_at)}</td>
            <td>
                <div class="action-buttons">
                    <button class="btn-action" data-action="show-qr" data-account-id="${account.id || account.account_id}" title="Show QR Code">
                        <i class="fas fa-qrcode"></i>
                    </button>
                    ${account.status !== 'ready' ? `
                        <button class="btn-action" data-action="reconnect" data-account-id="${account.id || account.account_id}" title="Reconnect">
                            <i class="fas fa-sync-alt"></i>
                        </button>
                    ` : ''}
                    <button class="btn-action" data-action="webhooks" data-account-id="${account.id || account.account_id}" title="Manage Webhooks">
                        <i class="fas fa-plug"></i>
                    </button>
                    <button class="btn-action danger" data-action="delete" data-account-id="${account.id || account.account_id}" title="Delete Account">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        </tr>
    `;
    }).join('');
}

// Handle Create Account
async function handleCreateAccount(e) {
    e.preventDefault();

    const accountName = document.getElementById('accountName').value.trim();
    const accountDescription = document.getElementById('accountDescription').value.trim();

    if (!accountName) {
        showAlert('Please enter an account name', 'error');
        return;
    }

    try {
        const response = await fetch('/api/accounts', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            credentials: 'include',
            body: JSON.stringify({
                name: accountName,
                description: accountDescription || null
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to create account');
        }

        showAlert('Account created successfully! Waiting for QR code...', 'success');
        closeModal('createAccountModal');
        document.getElementById('createAccountForm').reset();

        // Show QR modal
        openModal('qrModal');
        document.getElementById('qrAccountId').textContent = data.id || accountName;
        document.getElementById('qrCode').innerHTML = '<div style="text-align: center; padding: 40px;"><i class="fas fa-spinner fa-spin" style="font-size: 48px;"></i><p style="margin-top: 20px;">Generating QR code...</p></div>';

        // Reload accounts
        loadAccounts();
        loadStats();

    } catch (error) {
        console.error('Error creating account:', error);
        showAlert(error.message, 'error');
    }
}

// Display QR Code
function displayQRCode(accountId, qrData) {
    const currentQRAccountId = document.getElementById('qrAccountId').textContent;
    
    if (currentQRAccountId === accountId) {
        document.getElementById('qrCode').innerHTML = `
            <div class="qr-container">
                <img src="${qrData}" alt="QR Code">
                <div class="scanning-effect"></div>
            </div>
            <p style="text-align: center; margin-top: 20px; color: var(--text-secondary);">
                Scan this QR code with WhatsApp
            </p>
        `;
    }
}

// Show QR Code for existing account
async function showQRCode(accountId) {
    try {
        const response = await fetch(`/api/accounts/${accountId}/qr`, {
            method: 'GET',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || 'Failed to get QR code');
        }

        const data = await response.json();
        
        openModal('qrModal');
        document.getElementById('qrAccountId').textContent = accountId;
        
        if (data.qr_code) {
            document.getElementById('qrCode').innerHTML = `
                <div class="qr-container">
                    <img src="${data.qr_code}" alt="QR Code" style="width: 100%; height: 100%;">
                    <div class="scanning-effect"></div>
                </div>
            `;
        } else if (data.status === 'ready') {
            document.getElementById('qrCode').innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <i class="fas fa-check-circle" style="font-size: 48px; color: var(--success);"></i>
                    <p style="margin-top: 20px; color: var(--success);">Account is already connected!</p>
                </div>
            `;
        } else {
            document.getElementById('qrCode').innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <i class="fas fa-spinner fa-spin" style="font-size: 48px;"></i>
                    <p style="margin-top: 20px;">Generating QR code...</p>
                </div>
            `;
        }

    } catch (error) {
        console.error('Error getting QR code:', error);
        showAlert(error.message, 'error');
    }
}

// Reconnect Account
async function reconnectAccount(accountId) {
    try {
        const response = await fetch(`/api/accounts/${accountId}/reconnect`, {
            method: 'POST',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || 'Failed to reconnect');
        }

        showAlert('Reconnecting account...', 'info');
        
        // Show QR modal
        openModal('qrModal');
        document.getElementById('qrAccountId').textContent = accountId;
        document.getElementById('qrCode').innerHTML = '<div style="text-align: center; padding: 40px;"><i class="fas fa-spinner fa-spin" style="font-size: 48px;"></i><p style="margin-top: 20px;">Generating QR code...</p></div>';

    } catch (error) {
        console.error('Error reconnecting account:', error);
        showAlert(error.message, 'error');
    }
}

// Delete Account
async function deleteAccount(accountId) {
    if (!confirm('Are you sure you want to delete this account?')) {
        return;
    }

    try {
        const response = await fetch(`/api/accounts/${accountId}`, {
            method: 'DELETE',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || 'Failed to delete account');
        }

        showAlert('Account deleted successfully', 'success');
        loadAccounts();
        loadStats();

    } catch (error) {
        console.error('Error deleting account:', error);
        showAlert(error.message, 'error');
    }
}

// Handle Send Message
async function handleSendMessage(e) {
    e.preventDefault();
    
    console.log('Send message form submitted');

    const accountId = document.getElementById('messageAccountId').value;
    const recipient = document.getElementById('messageRecipient').value.trim();
    const message = document.getElementById('messageText').value.trim();
    const mediaFileInput = document.getElementById('messageMedia');
    const mediaFile = mediaFileInput && mediaFileInput.files && mediaFileInput.files.length > 0 ? mediaFileInput.files[0] : null;

    console.log('Form values:', { accountId, recipient, message, hasMediaFile: !!mediaFile });

    if (!accountId) {
        showAlert('Please select an account', 'error');
        return;
    }

    if (!recipient) {
        showAlert('Please enter recipient number', 'error');
        return;
    }

    if (!message && !mediaFile) {
        showAlert('Please enter a message or attach media', 'error');
        return;
    }

    // Show loading state
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalBtnContent = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="btn-content"><i class="fas fa-spinner fa-spin"></i> Sending...</span>';

    try {
        let response;

        if (mediaFile) {
            // Send media message
            console.log('Sending media message...');
            const formData = new FormData();
            formData.append('account_id', accountId);
            formData.append('number', recipient);
            if (message) {
                formData.append('caption', message);
            }
            formData.append('media', mediaFile);

            response = await fetch('/api/send-media', {
                method: 'POST',
                credentials: 'include',
                body: formData
            });
        } else {
            // Send text message
            console.log('Sending text message to /api/send with:', {
                account_id: accountId,
                number: recipient,
                message: message
            });
            
            response = await fetch('/api/send', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({
                    account_id: accountId,
                    number: recipient,
                    message: message
                })
            });
        }

        const data = await response.json();

        console.log('Send message response:', response.status, data);

        if (!response.ok) {
            // Show detailed validation errors if available
            if (data.details && Array.isArray(data.details)) {
                const errorMessages = data.details.map(d => `${d.field}: ${d.message}`).join('\n');
                throw new Error(`Validation Failed:\n${errorMessages}`);
            }
            throw new Error(data.error || data.message || 'Failed to send message');
        }

        showAlert('Message sent successfully!', 'success');
        closeModal('sendMessageModal');
        document.getElementById('sendMessageForm').reset();
        
        // Re-enable button
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnContent;

        loadStats();
        loadActivities();

    } catch (error) {
        console.error('Error sending message:', error);
        showAlert(error.message, 'error');
        
        // Re-enable button on error
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnContent;
        }
    }
}

// Load Account Options
async function loadAccountOptions() {
    const select = document.getElementById('messageAccountId');
    
    select.innerHTML = '<option value="">Select Account</option>';
    
    const readyAccounts = accounts.filter(acc => acc.status === 'ready');
    
    console.log('Ready accounts for dropdown:', readyAccounts);
    
    if (readyAccounts.length === 0) {
        select.innerHTML = '<option value="">No accounts available</option>';
        return;
    }

    readyAccounts.forEach(account => {
        const option = document.createElement('option');
        const accountId = account.id || account.account_id;
        option.value = accountId;
        option.textContent = `${account.name || account.account_id} (${account.phone_number || 'Not connected'})`;
        console.log(`Adding account option: ${accountId} - ${option.textContent}`);
        select.appendChild(option);
    });
}

// Open Webhook Modal
async function openWebhookModal(accountId) {
    openModal('webhooksModal');
    document.getElementById('webhookAccountId').value = accountId;
    
    await loadWebhooks(accountId);
}

// Load Webhooks
async function loadWebhooks(accountId) {
    try {
        const response = await fetch(`/api/accounts/${accountId}/webhooks`, {
            credentials: 'include'
        });

        if (!response.ok) throw new Error('Failed to fetch webhooks');

        const data = await response.json();
        webhooks = data;

        renderWebhooksList(accountId);

    } catch (error) {
        console.error('Error loading webhooks:', error);
        showAlert('Failed to load webhooks', 'error');
    }
}

// Render Webhooks List
function renderWebhooksList(accountId) {
    const list = document.getElementById('webhooksList');
    
    if (webhooks.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-webhook empty-icon"></i>
                <p>No webhooks configured</p>
            </div>
        `;
        return;
    }

    list.innerHTML = webhooks.map(webhook => `
        <div style="padding: 15px; background: rgba(255, 255, 255, 0.03); border-radius: 8px; margin-bottom: 10px; border: 1px solid var(--border-color);">
            <div style="display: flex; justify-content: space-between; align-items: start; gap: 15px;">
                <div style="flex: 1;">
                    <div style="font-weight: 600; margin-bottom: 5px; word-break: break-all;">${webhook.url}</div>
                    ${webhook.secret ? `
                        <div style="font-size: 12px; color: var(--primary); margin-bottom: 3px;">
                            <i class="fas fa-key"></i> Secret: ${webhook.secret.substring(0, 10)}${'*'.repeat(Math.max(0, (webhook.secret.length || 10) - 10))}
                        </div>
                    ` : ''}
                    <div style="font-size: 12px; color: var(--text-secondary);">
                        ${webhook.is_active ? '<span style="color: var(--success);"><i class="fas fa-check-circle"></i> Active</span>' : '<span style="color: var(--warning);"><i class="fas fa-pause-circle"></i> Inactive</span>'}
                        · Created: ${formatDate(webhook.created_at)}
                    </div>
                </div>
                <button class="btn-action danger" data-action="delete-webhook" data-webhook-id="${webhook.id}" data-account-id="${accountId}" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// Handle Create Webhook
async function handleCreateWebhook(e) {
    e.preventDefault();

    const accountId = document.getElementById('newWebhookAccountId').value;
    const url = document.getElementById('webhookUrl').value.trim();
    const secret = document.getElementById('webhookSecret').value.trim();
    const isActive = document.getElementById('webhookActive').checked;

    if (!accountId || !url) {
        showAlert('Please fill in all required fields', 'error');
        return;
    }

    try {
        const webhookData = {
            url: url,
            is_active: isActive
        };
        
        if (secret) {
            webhookData.secret = secret;
        }

        const response = await fetch(`/api/accounts/${accountId}/webhooks`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            credentials: 'include',
            body: JSON.stringify(webhookData)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to create webhook');
        }

        showAlert('Webhook created successfully!', 'success');
        closeModal('createWebhookModal');
        document.getElementById('createWebhookForm').reset();
        
        // Reload webhooks if the modal is still showing the list
        const webhookAccountId = document.getElementById('webhookAccountId').value;
        if (webhookAccountId === accountId) {
            await loadWebhooks(accountId);
            openModal('webhooksModal');
        }

    } catch (error) {
        console.error('Error creating webhook:', error);
        showAlert(error.message, 'error');
    }
}

// Delete Webhook
async function deleteWebhook(webhookId, accountId) {
    if (!confirm('Are you sure you want to delete this webhook?')) {
        return;
    }

    try {
        const response = await fetch(`/api/accounts/${accountId}/webhooks/${webhookId}`, {
            method: 'DELETE',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || 'Failed to delete webhook');
        }

        showAlert('Webhook deleted successfully', 'success');
        await loadWebhooks(accountId);

    } catch (error) {
        console.error('Error deleting webhook:', error);
        showAlert(error.message, 'error');
    }
}

// Load Activities
async function loadActivities() {
    try {
        const response = await fetch('/api/messages?limit=10', {
            credentials: 'include'
        });

        if (!response.ok) throw new Error('Failed to fetch activities');

        const data = await response.json();
        activities = data;

        renderActivities();

    } catch (error) {
        console.error('Error loading activities:', error);
    }
}

// Render Activities
function renderActivities() {
    const feed = document.getElementById('activityFeed');
    
    if (activities.length === 0) {
        feed.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-chart-line empty-icon"></i>
                <p>No recent activity</p>
            </div>
        `;
        return;
    }

    feed.innerHTML = activities.map(activity => `
        <div style="padding: 15px; border-bottom: 1px solid var(--border-color);">
            <div style="display: flex; gap: 12px;">
                <div style="width: 35px; height: 35px; border-radius: 50%; background: rgba(0, 243, 255, 0.2); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                    <i class="fas fa-${activity.direction === 'outgoing' ? 'paper-plane' : 'inbox'}" style="color: var(--primary);"></i>
                </div>
                <div style="flex: 1;">
                    <div style="font-size: 14px; margin-bottom: 5px;">
                        <span style="font-weight: 600;">${activity.direction === 'outgoing' ? 'Sent to' : 'Received from'}</span> ${activity.from_number || activity.to_number}
                    </div>
                    <div style="font-size: 12px; color: var(--text-secondary);">${activity.message_type} • ${formatDate(activity.created_at)}</div>
                </div>
            </div>
        </div>
    `).join('');
}

// Add Activity Item (Real-time)
function addActivityItem(data) {
    activities.unshift(data);
    if (activities.length > 10) activities.pop();
    renderActivities();
}

// Get Message Stats
async function getMessageStats() {
    try {
        const response = await fetch('/api/messages?limit=1000', {
            credentials: 'include'
        });

        if (!response.ok) return { total: 0, successRate: '100%' };

        const data = await response.json();
        const total = data.length;
        const success = data.filter(m => m.status === 'sent' || m.status === 'delivered').length;
        const successRate = total > 0 ? Math.round((success / total) * 100) : 100;

        return { total, successRate: `${successRate}%` };

    } catch (error) {
        return { total: 0, successRate: '100%' };
    }
}

// Modal Functions
function openModal(modalId) {
    console.log('Opening modal:', modalId);
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('active');
        
        // Load account options if it's send message modal
        if (modalId === 'sendMessageModal') {
            loadAccountOptions();
        }
        
        // Load account options for webhook creation
        if (modalId === 'createWebhookModal') {
            loadWebhookAccountOptions();
        }
        
        console.log('Modal opened successfully:', modalId);
    } else {
        console.error('Modal not found:', modalId);
    }
}

function closeModal(modalId) {
    console.log('Closing modal:', modalId);
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
    } else {
        console.error('Modal not found for closing:', modalId);
    }
}

// Load Webhook Account Options
function loadWebhookAccountOptions() {
    const select = document.getElementById('newWebhookAccountId');
    
    select.innerHTML = '<option value="">Select Account</option>';
    
    accounts.forEach(account => {
        const option = document.createElement('option');
        option.value = account.account_id;
        option.textContent = `${account.name || account.account_id}`;
        select.appendChild(option);
    });
}

// Navigation
function navigateToSection(section) {
    // Update active nav
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active');
    });
    document.querySelector(`[data-section="${section}"]`).classList.add('active');

    // Handle section visibility
    // For now, all sections are visible on one page
    // Add section switching logic here if needed
}

function setActiveNav() {
    const currentPath = window.location.pathname;
    document.querySelectorAll('.nav-link').forEach(link => {
        if (link.getAttribute('data-section') === 'dashboard') {
            link.classList.add('active');
        }
    });
}

// Logout
function handleLogout() {
    if (confirm('Are you sure you want to logout?')) {
        localStorage.removeItem('authenticated');
        localStorage.removeItem('username');
        window.location.href = '/login.html';
    }
}

// Search
function handleSearch(e) {
    const query = e.target.value.toLowerCase();
    
    if (!query) {
        renderAccountsTable();
        return;
    }

    const filtered = accounts.filter(account => {
        return (account.name && account.name.toLowerCase().includes(query)) ||
               (account.account_id && account.account_id.toLowerCase().includes(query)) ||
               (account.phone_number && account.phone_number.toLowerCase().includes(query));
    });

    const tbody = document.getElementById('accountsTableBody');
    
    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center">
                    <div class="empty-state">
                        <i class="fas fa-search"></i>
                        <p>No accounts found matching "${query}"</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    const currentAccounts = accounts;
    accounts = filtered;
    renderAccountsTable();
    accounts = currentAccounts;
}

// Alert System
function showAlert(message, type = 'info') {
    const container = document.getElementById('alertContainer');
    const alert = document.createElement('div');
    alert.className = `alert alert-${type}`;
    alert.innerHTML = `
        <i class="fas fa-${getAlertIcon(type)}"></i>
        <span>${message}</span>
    `;
    
    container.appendChild(alert);

    setTimeout(() => {
        alert.style.animation = 'slideOutRight 0.3s ease forwards';
        setTimeout(() => {
            alert.remove();
        }, 300);
    }, 5000);
}

function getAlertIcon(type) {
    const icons = {
        success: 'check-circle',
        error: 'exclamation-circle',
        warning: 'exclamation-triangle',
        info: 'info-circle'
    };
    return icons[type] || 'info-circle';
}

// Utility Functions
function formatDate(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now - date;
    
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    
    return date.toLocaleDateString();
}

// Create Particles
function createParticles() {
    const container = document.querySelector('.particles');
    if (!container) return;

    for (let i = 0; i < 30; i++) {
        const particle = document.createElement('div');
        particle.className = 'particle';
        particle.style.left = `${Math.random() * 100}%`;
        particle.style.top = `${Math.random() * 100}%`;
        particle.style.animationDelay = `${Math.random() * 10}s`;
        particle.style.animationDuration = `${10 + Math.random() * 10}s`;
        container.appendChild(particle);
    }
}

// Custom View Functions
function showWebhooksView() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = '<div class="cyber-card"><div class="card-header"><h2 class="card-title">Webhooks Management</h2><p class="card-subtitle">Manage webhooks for all accounts</p></div><div style="padding: 20px;"><div id="allWebhooksContainer"><div style="text-align: center; padding: 40px; color: var(--text-secondary);"><i class="fas fa-spinner fa-spin" style="font-size: 32px;"></i><p style="margin-top: 15px;">Loading webhooks...</p></div></div></div></div>';
    loadAllWebhooks();
}

async function loadAllWebhooks() {
    const container = document.getElementById('allWebhooksContainer');
    if (!container) return;
    
    try {
        const accountsResponse = await fetch('/api/accounts', { credentials: 'include' });
        const accounts = await accountsResponse.json();
        
        if (accounts.length === 0) {
            container.innerHTML = '<div style="text-align: center; padding: 40px;"><i class="fas fa-inbox" style="font-size: 48px; opacity: 0.3;"></i><p style="margin-top: 15px;">No accounts found</p></div>';
            return;
        }
        
        let html = '';
        for (const account of accounts) {
            const webhooksResponse = await fetch('/api/accounts/' + account.id + '/webhooks', { credentials: 'include' });
            const webhooks = await webhooksResponse.json();
            
            html += '<div class="cyber-card" style="margin-bottom: 20px;"><div class="card-header"><div><h3 style="margin: 0; font-size: 16px;">' + (account.name || 'Unnamed') + '</h3><p style="font-size: 12px; color: var(--text-secondary); margin: 5px 0 0 0;">' + (account.phone_number || 'Not connected') + '</p></div></div><div style="padding: 15px;">';
            
            if (webhooks.length === 0) {
                html += '<p style="color: var(--text-secondary); text-align: center; padding: 20px;">No webhooks configured</p>';
            } else {
                webhooks.forEach(wh => {
                    html += '<div style="background: rgba(0,243,255,0.05); border: 1px solid rgba(0,243,255,0.2); border-radius: 8px; padding: 15px; margin-bottom: 10px;"><div style="display: flex; justify-content: space-between;"><div style="flex: 1;"><div style="font-family: monospace; font-size: 12px;">' + wh.url + '</div><div style="font-size: 11px; color: var(--text-secondary);">Secret: ' + (wh.secret ? '••••••••' : 'None') + '</div></div></div></div>';
                });
            }
            
            html += '</div></div>';
        }
        
        container.innerHTML = html;
    } catch (error) {
        console.error('Error loading webhooks:', error);
        container.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--error);"><i class="fas fa-exclamation-circle" style="font-size: 48px;"></i><p style="margin-top: 15px;">Failed to load webhooks</p></div>';
    }
}

function showMessagesView() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = '<div class="cyber-card"><div class="card-header"><div><h2 class="card-title">Messages</h2><p class="card-subtitle">View all messages</p></div><button class="btn-cyber" onclick="openModal(\'sendMessageModal\');"><span class="btn-content"><i class="fas fa-paper-plane"></i> Send Message</span></button></div><div id="messagesContainer" style="padding: 20px;"><div style="text-align: center; padding: 40px;"><i class="fas fa-spinner fa-spin" style="font-size: 32px;"></i><p style="margin-top: 15px;">Loading messages...</p></div></div></div>';
    loadAllMessages();
}

async function loadAllMessages() {
    const container = document.getElementById('messagesContainer');
    if (!container) return;
    
    try {
        const response = await fetch('/api/messages?limit=50', { credentials: 'include' });
        const messages = await response.json();
        
        if (messages.length === 0) {
            container.innerHTML = '<div style="text-align: center; padding: 40px;"><i class="fas fa-inbox" style="font-size: 48px; opacity: 0.3;"></i><p style="margin-top: 15px;">No messages found</p></div>';
            return;
        }
        
        let html = '';
        messages.forEach(msg => {
            const direction = msg.direction || 'unknown';
            const from = msg.sender || msg.from_number || msg.to_number || 'Unknown';
            const text = msg.body || msg.message || msg.caption || 'No text';
            const date = formatDate(msg.created_at);
            
            html += '<div style="background: rgba(0,243,255,0.05); border: 1px solid rgba(0,243,255,0.2); border-radius: 8px; padding: 15px; margin-bottom: 10px;"><div style="display: flex; justify-content: space-between; margin-bottom: 10px;"><div><span style="color: var(--primary);">' + (direction === 'outgoing' ? 'To' : 'From') + ': </span><span>' + from + '</span></div><span style="font-size: 11px;">' + date + '</span></div><div style="color: var(--text-secondary); font-size: 13px;">' + text + '</div></div>';
        });
        
        container.innerHTML = html;
    } catch (error) {
        console.error('Error loading messages:', error);
        container.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--error);"><i class="fas fa-exclamation-circle" style="font-size: 48px;"></i><p style="margin-top: 15px;">Failed to load messages</p></div>';
    }
}

// Analytics Charts
let chartInstances = {};

function createAnalyticsCharts() {
    console.log('Creating analytics charts...');
    
    // Check if Chart.js is loaded
    if (typeof Chart === 'undefined') {
        console.error('Chart.js is not loaded!');
        setTimeout(createAnalyticsCharts, 1000); // Retry after 1 second
        return;
    }
    
    console.log('Chart.js loaded successfully');
    
    // Destroy existing charts
    Object.values(chartInstances).forEach(chart => {
        if (chart) chart.destroy();
    });
    chartInstances = {};
    
    // Get current stats
    const totalAccounts = accounts.length;
    const activeAccounts = accounts.filter(acc => acc.status === 'ready').length;
    const inactiveAccounts = totalAccounts - activeAccounts;
    
    console.log('Chart data:', { totalAccounts, activeAccounts, inactiveAccounts });
    
    // Chart 1: Accounts Overview (Doughnut)
    const ctx1 = document.getElementById('chart1');
    console.log('Chart1 canvas:', ctx1);
    if (ctx1) {
        chartInstances.chart1 = new Chart(ctx1, {
            type: 'doughnut',
            data: {
                labels: ['Active', 'Inactive'],
                datasets: [{
                    data: [activeAccounts, inactiveAccounts],
                    backgroundColor: ['#00f3ff', '#ff0080'],
                    borderColor: '#0a1929',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                }
            }
        });
    }
    
    // Chart 2: Active Accounts Trend (Line)
    const ctx2 = document.getElementById('chart2');
    if (ctx2) {
        // Generate dummy trend data (last 7 days)
        const days = 7;
        const labels = [];
        const data = [];
        for (let i = days - 1; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            labels.push(date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
            data.push(Math.max(0, activeAccounts - Math.floor(Math.random() * 2)));
        }
        
        chartInstances.chart2 = new Chart(ctx2, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    borderColor: '#00f3ff',
                    backgroundColor: 'rgba(0, 243, 255, 0.1)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2,
                    pointRadius: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    x: {
                        display: false
                    },
                    y: {
                        display: false
                    }
                }
            }
        });
    }
    
    // Chart 3: Messages Volume (Bar)
    const ctx3 = document.getElementById('chart3');
    if (ctx3) {
        // Generate dummy message volume data
        const hours = ['00', '04', '08', '12', '16', '20'];
        const messageData = hours.map(() => Math.floor(Math.random() * 50));
        
        chartInstances.chart3 = new Chart(ctx3, {
            type: 'bar',
            data: {
                labels: hours,
                datasets: [{
                    data: messageData,
                    backgroundColor: '#00f3ff',
                    borderColor: '#00f3ff',
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    x: {
                        display: false
                    },
                    y: {
                        display: false
                    }
                }
            }
        });
    }
    
    // Chart 4: Success Rate (Radial/Polar)
    const ctx4 = document.getElementById('chart4');
    if (ctx4) {
        const successRateEl = document.querySelector('[data-stat="successRate"]');
        const successRate = successRateEl ? parseInt(successRateEl.textContent) || 100 : 100;
        
        chartInstances.chart4 = new Chart(ctx4, {
            type: 'polarArea',
            data: {
                labels: ['Success', 'Failed'],
                datasets: [{
                    data: [successRate, 100 - successRate],
                    backgroundColor: ['#00ff88', '#ff0080'],
                    borderColor: '#0a1929',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    r: {
                        display: false
                    }
                }
            }
        });
    }
    
    console.log('Analytics charts created successfully!', {
        chart1: !!chartInstances.chart1,
        chart2: !!chartInstances.chart2,
        chart3: !!chartInstances.chart3,
        chart4: !!chartInstances.chart4
    });
}

// Auto-refresh data
setInterval(() => {
    loadStats();
    loadAccounts();
    loadActivities();
}, 30000); // Refresh every 30 seconds
