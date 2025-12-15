// Global variables
let socket = null;
let isConnected = false;

// DOM Elements
const serverStatus = document.getElementById('serverStatus');
const arduinoStatus = document.getElementById('arduinoStatus');
const sensorStatus = document.getElementById('sensorStatus');
const doorStatusIndicator = document.getElementById('doorStatusIndicator');
const doorStatusText = document.getElementById('doorStatusText');
const lastUnlockedBy = document.getElementById('lastUnlockedBy').querySelector('span');
const lastUnlockedTime = document.getElementById('lastUnlockedTime').querySelector('span');
const totalUsers = document.getElementById('totalUsers');
const todayAccess = document.getElementById('todayAccess');
const fingerprintCount = document.getElementById('fingerprintCount');
const enrollmentStatus = document.getElementById('enrollmentStatus');
const logsBody = document.getElementById('logsBody');
const usersContainer = document.getElementById('usersContainer');
const currentTime = document.getElementById('currentTime');

// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    init();
});

function init() {
    connectWebSocket();
    updateClock();
    setInterval(updateClock, 1000);
    loadInitialData();
}

// Connect to WebSocket server
function connectWebSocket() {
    console.log('Connecting to WebSocket server...');
    
    // Connect to server on the same host
    const serverUrl = window.location.hostname === 'supabase' 
        ? 'https://xhbyqkzxezfuosmolqus.supabase.co' 
        : window.location.origin;
    
    socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 5,
        reconnectionDelay: 1000
    });
    
    // Connection events
    socket.on('connect', () => {
        console.log('✅ Connected to server');
        isConnected = true;
        updateStatus(serverStatus, 'online', 'Server: Online');
        showNotification('Connected to server', 'success');
    });
    
    socket.on('disconnect', (reason) => {
        console.log('❌ Disconnected from server:', reason);
        isConnected = false;
        updateStatus(serverStatus, 'offline', 'Server: Offline');
        showNotification('Disconnected from server', 'error');
    });
    
    socket.on('connect_error', (error) => {
        console.error('Connection error:', error);
        updateStatus(serverStatus, 'offline', 'Server: Error');
        showNotification('Connection error: ' + error.message, 'error');
    });
    
    socket.on('reconnecting', (attemptNumber) => {
        console.log('Reconnecting attempt:', attemptNumber);
        updateStatus(serverStatus, 'connecting', `Server: Reconnecting (${attemptNumber})`);
    });
    
    // Server status
    socket.on('server_status', (data) => {
        console.log('Server status:', data);
        if (data.connected) {
            updateStatus(serverStatus, 'online', 'Server: Online');
        }
    });
    
    // Arduino status
    socket.on('arduino_status', (data) => {
        console.log('Arduino status:', data);
        if (data.connected) {
            updateStatus(arduinoStatus, 'online', 'Arduino: Connected');
        } else {
            updateStatus(arduinoStatus, 'offline', 'Arduino: Disconnected');
            if (data.error) {
                showNotification('Arduino error: ' + data.error, 'error');
            }
        }
    });
    
    // Sensor status
    socket.on('sensor_status', (data) => {
        console.log('Sensor status:', data);
        if (data.ready) {
            updateStatus(sensorStatus, 'online', 'Sensor: Ready');
        } else {
            updateStatus(sensorStatus, 'offline', 'Sensor: Error');
            if (data.error) {
                showNotification('Sensor error: ' + data.error, 'error');
            }
        }
    });
    
    // Door status updates
    socket.on('status', (data) => {
        console.log('Door status update:', data);
        updateDoorStatus(data.is_locked, data.last_unlocked_by, data.last_unlocked_at);
    });
    
    // Access events (fingerprint scans)
    socket.on('access', (data) => {
        console.log('Access event:', data);
        showNotification(
            `${data.user} ${data.status === 'success' ? 'unlocked' : 'failed to unlock'} the door`, 
            data.status === 'success' ? 'success' : 'error'
        );
        
        if (data.status === 'success') {
            updateDoorStatus(false, data.user, data.timestamp);
        }
    });
    
    // Door action events
    socket.on('door_action', (data) => {
        console.log('Door action:', data);
        if (data.action === 'unlocking' || data.action === 'unlocked') {
            showNotification('Door is being unlocked', 'info');
        } else if (data.action === 'locking' || data.action === 'locked') {
            showNotification('Door is being locked', 'info');
        }
    });
    
    // Logs updates
    socket.on('logs_updated', (logs) => {
        console.log('Logs updated:', logs.length, 'entries');
        updateLogsTable(logs);
    });
    
    // Users updates
    socket.on('users_updated', (users) => {
        console.log('Users updated:', users.length, 'users');
        updateUsersList(users);
        updateStats(users);
    });
    
    // Enrollment updates
    socket.on('enrollment', (data) => {
        console.log('Enrollment update:', data);
        handleEnrollmentUpdate(data);
    });
}

// Update connection status display
function updateStatus(element, status, text) {
    if (element) {
        element.className = `status ${status}`;
        element.textContent = text;
    }
}

// Update door status
function updateDoorStatus(isLocked, user = null, time = null) {
    if (doorStatusIndicator && doorStatusText) {
        if (isLocked) {
            doorStatusIndicator.className = 'status-indicator';
            doorStatusIndicator.innerHTML = '<i class="fas fa-lock"></i>';
            doorStatusText.textContent = 'LOCKED';
            doorStatusText.className = '';
        } else {
            doorStatusIndicator.className = 'status-indicator unlocked';
            doorStatusIndicator.innerHTML = '<i class="fas fa-unlock"></i>';
            doorStatusText.textContent = 'UNLOCKED';
            doorStatusText.className = 'unlocked';
        }
    }
    
    if (user && lastUnlockedBy) {
        lastUnlockedBy.textContent = user;
    }
    
    if (time && lastUnlockedTime) {
        lastUnlockedTime.textContent = formatTime(time);
    }
}

// Handle enrollment updates
function handleEnrollmentUpdate(data) {
    if (!enrollmentStatus) return;
    
    if (data.step) {
        enrollmentStatus.innerHTML = `
            <p><i class="fas fa-info-circle"></i> Step ${data.step}/2: ${data.message || 'Processing...'}</p>
            <div class="progress" style="width: ${data.step * 50}%"></div>
        `;
        enrollmentStatus.className = 'enrollment-status info';
    } else if (data.cancelled) {
        enrollmentStatus.innerHTML = '<p><i class="fas fa-times-circle"></i> Enrollment cancelled</p>';
        enrollmentStatus.className = 'enrollment-status error';
        resetEnrollmentForm();
    } else if (data.success) {
        enrollmentStatus.innerHTML = '<p><i class="fas fa-check-circle"></i> Enrollment successful!</p>';
        enrollmentStatus.className = 'enrollment-status success';
        resetEnrollmentForm();
    }
}

// Load initial data
async function loadInitialData() {
    try {
        // Load door status
        const statusResponse = await fetch('/api/status');
        const doorData = await statusResponse.json();
        updateDoorStatus(doorData.is_locked, doorData.last_unlocked_by, doorData.last_unlocked_at);
        
        // Load logs
        await loadLogs();
        
        // Load users
        await loadUsers();
        
    } catch (error) {
        console.error('Error loading initial data:', error);
        showNotification('Error loading data: ' + error.message, 'error');
    }
}

// Load access logs
async function loadLogs() {
    try {
        const response = await fetch('/api/logs');
        const logs = await response.json();
        updateLogsTable(logs);
    } catch (error) {
        console.error('Error loading logs:', error);
        if (logsBody) {
            logsBody.innerHTML = '<tr><td colspan="4">Error loading logs</td></tr>';
        }
    }
}

// Update logs table
function updateLogsTable(logs) {
    if (!logsBody) return;
    
    logsBody.innerHTML = '';
    
    if (!logs || logs.length === 0) {
        logsBody.innerHTML = '<tr><td colspan="4">No access logs yet</td></tr>';
        return;
    }
    
    logs.slice(0, 20).forEach(log => {
        const row = document.createElement('tr');
        row.className = log.status === 'success' ? 'success' : 'error';
        
        row.innerHTML = `
            <td>${formatDateTime(log.timestamp)}</td>
            <td>${log.user_name || 'Unknown'}</td>
            <td>${log.access_type || 'fingerprint'}</td>
            <td>
                <span class="badge ${log.status}">
                    ${log.status === 'success' ? 'Success' : 'Failed'}
                </span>
            </td>
        `;
        
        logsBody.appendChild(row);
    });
}

// Load registered users
async function loadUsers() {
    try {
        const response = await fetch('/api/users');
        const users = await response.json();
        updateUsersList(users);
        updateStats(users);
    } catch (error) {
        console.error('Error loading users:', error);
        if (usersContainer) {
            usersContainer.innerHTML = '<div class="error">Error loading users</div>';
        }
    }
}

// Update users list
function updateUsersList(users) {
    if (!usersContainer) return;
    
    usersContainer.innerHTML = '';
    
    if (!users || users.length === 0) {
        usersContainer.innerHTML = '<div class="no-users">No registered users yet</div>';
        return;
    }
    
    users.forEach(user => {
        const userCard = document.createElement('div');
        userCard.className = 'user-card';
        
        userCard.innerHTML = `
            <h4>${user.name}</h4>
            <div class="user-id">ID: ${user.fingerprint_id}</div>
            <p>Registered: ${formatDate(user.created_at)}</p>
            <button onclick="deleteUser(${user.id})" class="btn delete-btn">
                Delete
            </button>
        `;
        
        usersContainer.appendChild(userCard);
    });
}

// Update statistics
function updateStats(users) {
    if (totalUsers) {
        totalUsers.textContent = users.length;
    }
    if (fingerprintCount) {
        fingerprintCount.textContent = users.length;
    }
    // Today's access would need more logic
    if (todayAccess) {
        todayAccess.textContent = '0'; // Placeholder
    }
}

// Manual door control
function manualUnlock() {
    if (socket && isConnected) {
        socket.emit('manual_unlock');
        showNotification('Sending unlock command...', 'info');
    } else {
        showNotification('Not connected to server', 'error');
    }
}

function manualLock() {
    if (socket && isConnected) {
        socket.emit('manual_lock');
        showNotification('Sending lock command...', 'info');
    } else {
        showNotification('Not connected to server', 'error');
    }
}

// Start enrollment
function startEnrollment() {
    const nameInput = document.getElementById('userName');
    const idInput = document.getElementById('fingerprintId');
    
    const name = nameInput ? nameInput.value.trim() : '';
    const fingerprintId = idInput ? idInput.value : '';
    
    if (!name || !fingerprintId) {
        showNotification('Please enter name and fingerprint ID', 'error');
        return;
    }
    
    if (socket && isConnected) {
        socket.emit('start_enrollment', {
            name: name,
            fingerprintId: parseInt(fingerprintId)
        });
        showNotification('Starting enrollment...', 'info');
        
        if (enrollmentStatus) {
            enrollmentStatus.innerHTML = '<p><i class="fas fa-spinner fa-spin"></i> Starting enrollment...</p>';
            enrollmentStatus.className = 'enrollment-status info';
        }
    } else {
        showNotification('Not connected to server', 'error');
    }
}

// Cancel enrollment
function cancelEnrollment() {
    if (socket && isConnected) {
        socket.emit('cancel_enrollment');
        showNotification('Cancelling enrollment...', 'warning');
    }
    resetEnrollmentForm();
}

// Reset enrollment form
function resetEnrollmentForm() {
    const nameInput = document.getElementById('userName');
    const idInput = document.getElementById('fingerprintId');
    
    if (nameInput) nameInput.value = '';
    if (idInput) idInput.value = '';
    
    if (enrollmentStatus) {
        enrollmentStatus.innerHTML = '<p>Ready to register new users</p>';
        enrollmentStatus.className = 'enrollment-status';
    }
}

// Delete user
async function deleteUser(userId) {
    if (!confirm('Are you sure you want to delete this user?')) return;
    
    try {
        const response = await fetch(`/api/users/${userId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            showNotification('User deleted successfully', 'success');
            loadUsers();
        } else {
            const error = await response.json();
            showNotification('Error: ' + error.error, 'error');
        }
    } catch (error) {
        showNotification('Error: ' + error.message, 'error');
    }
}

// Test servo
function testServo(angle) {
    if (socket && isConnected) {
        socket.emit('test_servo', angle);
        showNotification(`Testing servo at ${angle}°`, 'info');
    } else {
        showNotification('Not connected to server', 'error');
    }
}

// Update clock
function updateClock() {
    if (currentTime) {
        const now = new Date();
        currentTime.textContent = now.toLocaleTimeString();
    }
}

// Format date/time
function formatDateTime(dateString) {
    const date = new Date(dateString);
    return date.toLocaleString();
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString();
}

function formatTime(dateString) {
    const date = new Date(dateString);
    return date.toLocaleTimeString();
}

// Show notification
function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existing = document.querySelectorAll('.notification');
    existing.forEach(n => n.remove());
    
    // Create notification
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    
    // Add icon based on type
    let icon = 'info-circle';
    if (type === 'success') icon = 'check-circle';
    if (type === 'error') icon = 'exclamation-circle';
    if (type === 'warning') icon = 'exclamation-triangle';
    
    notification.innerHTML = `
        <i class="fas fa-${icon}"></i>
        <span>${message}</span>
    `;
    
    document.body.appendChild(notification);
    
    // Auto-remove after 5 seconds
    setTimeout(() => {
        if (notification.parentNode) {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }
    }, 5000);
}

// Make functions available globally
window.manualUnlock = manualUnlock;
window.manualLock = manualLock;
window.startEnrollment = startEnrollment;
window.cancelEnrollment = cancelEnrollment;
window.deleteUser = deleteUser;
window.testServo = testServo;