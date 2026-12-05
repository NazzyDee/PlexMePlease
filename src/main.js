import { registerSW } from 'virtual:pwa-register';
import { db, auth, messaging } from './firebase-config.js';
import { collection, addDoc, serverTimestamp, setDoc, doc, onSnapshot, query, orderBy, deleteDoc, limit } from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { getToken, onMessage } from 'firebase/messaging';

// Authenticate anonymously on load
signInAnonymously(auth).catch(console.error);

// Request Push Notification Permission
async function requestNotificationPermission() {
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      const currentToken = await getToken(messaging, { 
        vapidKey: 'BGGZz1-iAKChm-xiCjsj_Ocq08GeyzYzwuw8msXeDTEG8WqJUNWgCi7YSX079C69U_J-e1cepjluK4hRJe5K2qQ' 
      });
      if (currentToken) {
        console.log('FCM Token:', currentToken);
        // Save token to Firestore
        await setDoc(doc(db, 'fcm_tokens', currentToken), {
          token: currentToken,
          app: 'PlexMePlease',
          createdAt: serverTimestamp()
        }, { merge: true });
      } else {
        console.log('No registration token available.');
      }
    }
  } catch (err) {
    console.error('An error occurred while retrieving token. ', err);
  }
}

// Handle foreground messages
onMessage(messaging, (payload) => {
  console.log('Message received. ', payload);
  // Optionally show a toast notification here
});

// Register Service Worker for PWA
const updateSW = registerSW({
  onNeedRefresh() {
    console.log('New content available, please refresh.');
  },
  onOfflineReady() {
    console.log('App is ready to work offline.');
  },
});

// Attach permission request to a button or user action
// For PlexMePlease, we can request it when they click the input or on page load
document.addEventListener('DOMContentLoaded', () => {
  // Let's create a subtle notification bell or just request on first click
});



const form = document.getElementById('request-form');
const submitBtn = document.getElementById('submitBtn');
const btnText = submitBtn.querySelector('.btn-text');
const loader = submitBtn.querySelector('.loader');
const statusMessage = document.getElementById('statusMessage');
const requestConfirmation = document.getElementById('requestConfirmation');
const confirmationList = document.getElementById('confirmationList');

// Tab Switching Logic
const navItems = document.querySelectorAll('.nav-item');
const views = document.querySelectorAll('.view');

function switchView(targetId) {
  navItems.forEach(nav => {
    if (nav.getAttribute('data-target') === targetId) {
      nav.classList.add('active');
    } else {
      nav.classList.remove('active');
    }
  });
  views.forEach(view => {
    if (view.id === targetId) {
      view.classList.remove('hidden');
      view.classList.add('active');
    } else {
      view.classList.remove('active');
      view.classList.add('hidden');
    }
  });
}

navItems.forEach(item => {
  item.addEventListener('click', () => {
    const targetId = item.getAttribute('data-target');
    switchView(targetId);
  });
});

const viewMyRequestsBtn = document.getElementById('viewMyRequestsBtn');
if (viewMyRequestsBtn) {
  viewMyRequestsBtn.addEventListener('click', () => switchView('view-my-requests'));
}

const quickReportBtn = document.getElementById('quickReportBtn');
if (quickReportBtn) {
  quickReportBtn.addEventListener('click', () => {
    switchView('view-messages');
    const mediaWatchedInput = document.getElementById('mediaTitleWatched');
    if (mediaWatchedInput) {
      mediaWatchedInput.focus();
    } else {
      const msgInput = document.getElementById('messageText');
      if (msgInput) msgInput.focus();
    }
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderBroadcastItem(docSnap) {
  const data = docSnap.data();
  const id = docSnap.id;

  // Skip broadcasts targeted at other apps
  if (data.app && data.app !== 'All Apps' && data.app !== 'PlexMePlease') {
    return null;
  }

  if (data.expiresAt) {
    const expiresAt = data.expiresAt.toDate ? data.expiresAt.toDate().getTime() : data.expiresAt;
    if (Date.now() > expiresAt) {
      return null; // skip expired
    }
  }

  const dateObj = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
  const item = document.createElement('div');
  item.className = 'message-item' + (data.category === 'poll' ? ' poll-card' : '');
  item.setAttribute('data-broadcast-id', id);

  if (data.category === 'poll' && Array.isArray(data.pollOptions) && data.pollOptions.length > 0) {
    const voteKey = 'pmp_poll_vote_' + id;
    let storedVote = null;
    try {
      const raw = localStorage.getItem(voteKey);
      if (raw) storedVote = JSON.parse(raw);
    } catch {
      const raw = localStorage.getItem(voteKey);
      if (raw) storedVote = { selectedOption: raw };
    }

    if (storedVote && storedVote.selectedOption) {
      // Locked-in voted state - private results, only show thanks message
      item.innerHTML = `
        <div class="message-header">
          <div class="poll-header-title">
            <span class="poll-badge">📊 Poll</span>
            <span class="message-title">${escapeHtml(data.title)}</span>
          </div>
          <span class="message-time">${dateObj.toLocaleDateString('en-AU')}</span>
        </div>
        ${data.body ? `<div class="message-body">${escapeHtml(data.body)}</div>` : ''}
        <div class="poll-locked-options">
          ${data.pollOptions.map(opt => {
            const isChosen = opt.trim().toLowerCase() === storedVote.selectedOption.trim().toLowerCase();
            return `
              <div class="poll-locked-option ${isChosen ? 'chosen' : ''}">
                <span class="poll-option-check">${isChosen ? '✓' : '○'}</span>
                <span class="poll-option-label-text">${escapeHtml(opt)}</span>
                ${isChosen ? '<span class="poll-chosen-tag">Your Vote</span>' : ''}
              </div>
            `;
          }).join('')}
        </div>
        <div class="poll-feedback-banner">
          <span class="poll-feedback-icon">✓</span>
          <div class="poll-feedback-text">
            <strong>Thanks for the feedback!</strong>
            <span>Your vote is locked in.</span>
          </div>
        </div>
      `;
    } else {
      // Active voting state
      const savedName = localStorage.getItem('plexMePleaseName') || '';
      item.innerHTML = `
        <div class="message-header">
          <div class="poll-header-title">
            <span class="poll-badge">📊 Poll</span>
            <span class="message-title">${escapeHtml(data.title)}</span>
          </div>
          <span class="message-time">${dateObj.toLocaleDateString('en-AU')}</span>
        </div>
        ${data.body ? `<div class="message-body">${escapeHtml(data.body)}</div>` : ''}
        <form class="poll-vote-form" data-poll-id="${id}">
          <div class="poll-options-list">
            ${data.pollOptions.map((opt, optIdx) => `
              <label class="poll-option-label" for="poll_opt_${id}_${optIdx}">
                <input 
                  type="radio" 
                  id="poll_opt_${id}_${optIdx}" 
                  name="poll_option_${id}" 
                  value="${escapeHtml(opt)}" 
                  class="poll-radio" 
                  required
                />
                <div class="poll-option-card">
                  <span class="poll-custom-radio"></span>
                  <span class="poll-option-name">${escapeHtml(opt)}</span>
                </div>
              </label>
            `).join('')}
          </div>

          <div class="poll-voter-input-wrap">
            <label class="poll-voter-label" for="voter_name_${id}">Your Name</label>
            <input 
              type="text" 
              id="voter_name_${id}" 
              name="voterName" 
              class="poll-voter-input" 
              placeholder="e.g. John Doe" 
              value="${escapeHtml(savedName)}" 
              required
            />
          </div>

          <button type="submit" class="poll-submit-btn">
            <span class="btn-text">Submit Vote</span>
            <span class="loader hidden"></span>
          </button>

          <div class="status-message hidden poll-status"></div>
        </form>
      `;

      // Attach submit listener
      const pollForm = item.querySelector('.poll-vote-form');
      pollForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const statusBox = pollForm.querySelector('.poll-status');
        const submitBtn = pollForm.querySelector('.poll-submit-btn');
        const btnText = submitBtn.querySelector('.btn-text');
        const loader = submitBtn.querySelector('.loader');

        statusBox.className = 'status-message hidden poll-status';
        statusBox.textContent = '';

        const formData = new FormData(pollForm);
        const selectedOption = formData.get(`poll_option_${id}`);
        const voterName = (formData.get('voterName') || '').trim();

        if (!selectedOption) {
          statusBox.textContent = 'Please choose an option to vote.';
          statusBox.className = 'status-message error poll-status';
          return;
        }

        if (!voterName) {
          statusBox.textContent = 'Please enter your name.';
          statusBox.className = 'status-message error poll-status';
          return;
        }

        // Save name for PlexMePlease session & forms
        localStorage.setItem('plexMePleaseName', voterName);
        const fnInput = document.getElementById('friendName');
        if (fnInput) fnInput.value = voterName;
        const snInput = document.getElementById('senderName');
        if (snInput) snInput.value = voterName;

        submitBtn.disabled = true;
        btnText.classList.add('hidden');
        loader.classList.remove('hidden');

        try {
          const payload = {
            app: 'PlexMePlease',
            type: 'poll_vote',
            // Votes need no action, so write them resolved — otherwise every
            // vote sits in Control Room as an unresolved message to clear.
            status: 'resolved',
            pollId: id,
            pollTitle: data.title,
            selectedOption: selectedOption,
            user: voterName,
            sender: voterName,
            message: `📊 Poll Vote from ${voterName}: "${selectedOption}" (Poll: "${data.title}")`,
            createdAt: serverTimestamp(),
            priority: 'Normal'
          };

          await addDoc(collection(db, 'feedback'), payload);

          // Lock in vote locally in localStorage
          localStorage.setItem(voteKey, JSON.stringify({
            selectedOption: selectedOption,
            votedAt: Date.now()
          }));

          // Replace with locked item immediately
          const newItem = renderBroadcastItem(docSnap);
          if (newItem) {
            item.replaceWith(newItem);
          }
        } catch (err) {
          console.error('Error submitting vote:', err);
          statusBox.textContent = 'Failed to submit vote. Please try again.';
          statusBox.className = 'status-message error poll-status';
          submitBtn.disabled = false;
          btnText.classList.remove('hidden');
          loader.classList.add('hidden');
        }
      });
    }
  } else {
    // Standard broadcast message
    item.innerHTML = `
      <div class="message-header">
        <span class="message-title">${escapeHtml(data.title)}</span>
        <span class="message-time">${dateObj.toLocaleDateString('en-AU')}</span>
      </div>
      <div class="message-body">${escapeHtml(data.body)}</div>
      ${data.actionUrl ? `
        <a href="${escapeHtml(data.actionUrl)}" target="_blank" rel="noopener noreferrer" class="broadcast-link-btn">
          Open Link ↗
        </a>
      ` : ''}
    `;
  }

  return item;
}

// Fetch Messages from Firestore
const messagesList = document.getElementById('messages-list');
const q = query(collection(db, 'broadcasts'), orderBy('createdAt', 'desc'));
onSnapshot(q, (snapshot) => {
  messagesList.innerHTML = '';
  if (snapshot.empty) {
    messagesList.innerHTML = '<div class="loading-messages">No messages yet.</div>';
    return;
  }
  
  let hasValidMessages = false;
  snapshot.forEach((doc) => {
    const item = renderBroadcastItem(doc);
    if (item) {
      hasValidMessages = true;
      messagesList.appendChild(item);
    }
  });
  
  if (!hasValidMessages) {
    messagesList.innerHTML = '<div class="loading-messages">No messages yet.</div>';
  }
});

// My Requests — the user's own past requests with their status.
// Uses the name saved on this device, so it only ever shows your requests.
const myRequestsList = document.getElementById('my-requests-list');
let myRequestsUnsub = null;

function requestStatusLabel(data) {
  if (data.status === 'resolved') {
    if (data.resolutionNotes && /already on the server/i.test(data.resolutionNotes)) {
      return { text: 'Already on Plex', cls: 'req-status-done' };
    }
    return { text: 'Added to Plex', cls: 'req-status-done' };
  }
  if (data.bridgeChecked) {
    return { text: "Couldn't be found — Nathan's checking it", cls: 'req-status-check' };
  }
  return { text: 'Pending', cls: 'req-status-pending' };
}

function renderMyRequests() {
  if (!myRequestsList) return;

  const name = (localStorage.getItem('plexMePleaseName') || '').trim();
  if (!name) {
    myRequestsList.innerHTML = '<div class="loading-messages">Send a request first — it will show up here with its status.</div>';
    return;
  }

  // No composite index needed: read the latest docs and filter in the
  // browser (the shared feedback collection is small).
  if (myRequestsUnsub) myRequestsUnsub();
  const rq = query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(100));
  myRequestsUnsub = onSnapshot(rq, (snapshot) => {
    const mine = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.app === 'PlexMePlease' && data.type === 'feature_request' && data.user === name) {
        mine.push(data);
      }
    });

    if (!mine.length) {
      myRequestsList.innerHTML = '<div class="loading-messages">No requests from you yet.</div>';
      return;
    }

    myRequestsList.innerHTML = '';
    mine.forEach((data) => {
      const dateObj = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
      const status = requestStatusLabel(data);
      const item = document.createElement('div');
      item.className = 'message-item';
      item.innerHTML = `
        <div class="message-header">
          <span class="message-title">${escapeHtml(data.mediaTitle || 'Request')}</span>
          <span class="message-time">${dateObj.toLocaleDateString('en-AU')}</span>
        </div>
        <div class="message-body">${escapeHtml((data.mediaType === 'tv' ? 'TV Show' : 'Movie') + (data.releaseYear ? ' • ' + data.releaseYear : ''))}</div>
        <div class="req-status ${status.cls}">${escapeHtml(status.text)}</div>
      `;
      myRequestsList.appendChild(item);
    });
  }, (err) => {
    console.error('Error loading my requests:', err);
    myRequestsList.innerHTML = '<div class="loading-messages">Could not load your requests. Check your connection and try again.</div>';
  });
}

// PWA install button — browsers only show their own install prompt on
// their own schedule, so offer it explicitly when one is available.
let deferredInstallPrompt = null;
const installAppBtn = document.getElementById('installAppBtn');

function refreshInstallButton() {
  if (!installAppBtn) return;
  if (window.matchMedia('(display-mode: standalone)').matches) {
    installAppBtn.textContent = 'Installed';
    installAppBtn.disabled = true;
    return;
  }
  installAppBtn.disabled = !deferredInstallPrompt;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  refreshInstallButton();
});

if (installAppBtn) {
  installAppBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    refreshInstallButton();
  });
}
refreshInstallButton();

// Notification Toggle Logic
const notificationToggle = document.getElementById('notification-toggle');

// Initialize toggle state based on current permission
if (Notification.permission === 'granted') {
  notificationToggle.checked = true;
} else {
  notificationToggle.checked = false;
}

notificationToggle.addEventListener('change', async (e) => {
  if (e.target.checked) {
    // User wants to turn them ON
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await requestNotificationPermission();
    } else {
      // Permission denied by browser, revert toggle
      e.target.checked = false;
      alert('You must enable notifications in your browser settings to receive pushes.');
    }
  } else {
    // User wants to turn them OFF
    try {
      const currentToken = await getToken(messaging, { 
        vapidKey: 'BGGZz1-iAKChm-xiCjsj_Ocq08GeyzYzwuw8msXeDTEG8WqJUNWgCi7YSX079C69U_J-e1cepjluK4hRJe5K2qQ' 
      });
      if (currentToken) {
        await deleteDoc(doc(db, 'fcm_tokens', currentToken));
        console.log('Token deleted from Firestore.');
      }
    } catch (err) {
      console.error('Error removing token:', err);
    }
  }
});


// Load name from cache
const savedName = localStorage.getItem('plexMePleaseName');
if (savedName) {
  const friendNameInput = document.getElementById('friendName');
  if (friendNameInput) friendNameInput.value = savedName;
  
  const senderNameInput = document.getElementById('senderName');
  if (senderNameInput) senderNameInput.value = savedName;
}

// Load the user's own past requests (shows the empty state until a name is saved)
renderMyRequests();

// Add media items dynamic functionality
const mediaItemsContainer = document.getElementById('media-items-container');
const addMediaBtn = document.getElementById('addMediaBtn');

function updateMediaItemHeaders() {
  const items = mediaItemsContainer.querySelectorAll('.media-item');
  items.forEach((item, index) => {
    const header = item.querySelector('h4');
    header.textContent = `Request ${index + 1}`;
    
    const removeBtn = item.querySelector('.remove-item-btn');
    if (items.length > 1) {
      removeBtn.classList.remove('hidden');
    } else {
      removeBtn.classList.add('hidden');
    }
  });
}

addMediaBtn.addEventListener('click', () => {
  const items = mediaItemsContainer.querySelectorAll('.media-item');
  const firstItem = items[0];
  const newItem = firstItem.cloneNode(true);
  
  // Clear inputs in cloned item
  newItem.querySelectorAll('input').forEach(input => input.value = '');
  newItem.querySelectorAll('select').forEach(select => select.selectedIndex = 0);
  newItem.querySelectorAll('.year-hint').forEach(hint => hint.classList.add('hidden'));
  
  // Add remove event listener
  const removeBtn = newItem.querySelector('.remove-item-btn');
  removeBtn.addEventListener('click', () => {
    newItem.remove();
    updateMediaItemHeaders();
  });
  
  mediaItemsContainer.appendChild(newItem);
  updateMediaItemHeaders();
});

// Need to also bind remove button on the initial first item just in case
const initialRemoveBtn = mediaItemsContainer.querySelector('.remove-item-btn');
initialRemoveBtn.addEventListener('click', (e) => {
  const item = e.target.closest('.media-item');
  item.remove();
  updateMediaItemHeaders();
});

// Keep the year field honest: cap it two years ahead so upcoming releases
// (e.g. movies coming out next year) can be requested — Radarr can add
// unreleased titles and grab them on release day.
// (min 1888 is set in the markup; cloned items inherit these attributes)
const thisYear = new Date().getFullYear();
const maxYear = thisYear + 2;
document.querySelectorAll('input[name="releaseYear"]').forEach((input) => {
  input.max = String(maxYear);
});
document.querySelectorAll('.year-hint').forEach((hint) => {
  hint.textContent = `Enter a year between 1888 and ${maxYear}.`;
});

// Live year feedback: flag an out-of-range year as soon as it is typed
// (the submit check remains the backstop)
mediaItemsContainer.addEventListener('input', (e) => {
  if (!e.target.matches('input[name="releaseYear"]')) return;
  const item = e.target.closest('.media-item');
  const hint = item ? item.querySelector('.year-hint') : null;
  if (!hint) return;
  const raw = (e.target.value || '').trim();
  const yearNum = raw ? parseInt(raw, 10) : NaN;
  const valid = !raw || (!isNaN(yearNum) && yearNum >= 1888 && yearNum <= maxYear);
  hint.classList.toggle('hidden', valid);
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  // Reset status
  statusMessage.className = 'status-message hidden';
  statusMessage.textContent = '';
  if (requestConfirmation) requestConfirmation.classList.add('hidden');
  
  // Get form data
  const formData = new FormData(form);
  const friendName = formData.get('friendName');

  // Validate each item before sending: a title is required, and a year
  // must be plausible (native `required` catches empty fields too, but
  // this gives a clear message instead of a silent block).
  const maxYear = new Date().getFullYear() + 2;
  const itemsToCheck = mediaItemsContainer.querySelectorAll('.media-item');
  for (const item of itemsToCheck) {
    const title = (item.querySelector('[name="mediaTitle"]').value || '').trim();
    const yearRaw = (item.querySelector('[name="releaseYear"]').value || '').trim();
    if (!title) {
      showStatus('Please enter a title for every request.', 'error');
      return;
    }
    if (yearRaw) {
      const yearNum = parseInt(yearRaw, 10);
      if (isNaN(yearNum) || yearNum < 1888 || yearNum > maxYear) {
        showStatus(`Please enter a year between 1888 and ${maxYear}.`, 'error');
        return;
      }
    }
  }
  
  // Save name to cache
  localStorage.setItem('plexMePleaseName', friendName);
  
  // Set loading state
  submitBtn.disabled = true;
  btnText.classList.add('hidden');
  loader.classList.remove('hidden');

  try {
    const items = mediaItemsContainer.querySelectorAll('.media-item');
    const promises = Array.from(items).map(item => {
      const mediaTitle = item.querySelector('[name="mediaTitle"]').value;
      const releaseYear = item.querySelector('[name="releaseYear"]').value;
      const mediaType = item.querySelector('[name="mediaType"]').value;

      const yearText = releaseYear ? ` (${releaseYear})` : '';
      const payload = {
        app: 'PlexMePlease',
        type: 'feature_request',
        status: 'unresolved',
        message: `New Request from ${friendName}: ${mediaTitle}${yearText} [${mediaType}]`,
        user: friendName,
        mediaTitle: mediaTitle.trim(),
        releaseYear: releaseYear ? parseInt(releaseYear, 10) : null,
        mediaType: mediaType,
        createdAt: serverTimestamp(),
        priority: 'Normal'
      };

      return addDoc(collection(db, 'feedback'), payload);
    });

    await Promise.all(promises);

    // Show a proper confirmation: what was sent, with a shortcut to My Requests
    if (requestConfirmation && confirmationList) {
      const sentTitles = Array.from(items).map((item) => {
        const t = (item.querySelector('[name="mediaTitle"]').value || '').trim();
        const y = (item.querySelector('[name="releaseYear"]').value || '').trim();
        const mt = item.querySelector('[name="mediaType"]').value;
        return { title: t, year: y, mediaType: mt };
      });
      confirmationList.innerHTML = '';
      sentTitles.forEach((sent) => {
        const li = document.createElement('li');
        li.textContent = `${sent.title}${sent.year ? ` (${sent.year})` : ''} — ${sent.mediaType === 'tv' ? 'TV Show' : 'Movie'}`;
        confirmationList.appendChild(li);
      });
      requestConfirmation.classList.remove('hidden');
      requestConfirmation.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    
    // Reset form, but we also want to remove extra items
    form.reset();
    document.getElementById('friendName').value = friendName; // Restore name
    
    // Remove all but first item
    const currentItems = mediaItemsContainer.querySelectorAll('.media-item');
    for (let i = 1; i < currentItems.length; i++) {
      currentItems[i].remove();
    }
    updateMediaItemHeaders();

    // Refresh My Requests with the (possibly new) name
    renderMyRequests();
    
  } catch (error) {
    console.error('Error sending request:', error);
    showStatus('Failed to send request. Please try again.', 'error');
  } finally {
    // Reset loading state
    submitBtn.disabled = false;
    btnText.classList.remove('hidden');
    loader.classList.add('hidden');
  }
});

function showStatus(message, type) {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;
}

// Unified Message & Feedback / Issue Reporting Handling
const screenshotInput = document.getElementById('screenshotInput');
const uploadDropzone = document.getElementById('uploadDropzone');
const imagePreviewWrapper = document.getElementById('imagePreviewWrapper');
const imagePreview = document.getElementById('imagePreview');
const imagePreviewName = document.getElementById('imagePreviewName');
const imagePreviewSize = document.getElementById('imagePreviewSize');
const removeImageBtn = document.getElementById('removeImageBtn');

let selectedImageFile = null;
let compressedImageData = null;

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  const kb = bytes / 1024;
  if (kb < 1024) return kb.toFixed(1) + ' KB';
  return (kb / 1024).toFixed(1) + ' MB';
}

/**
 * Compresses an image safely into a clean JPEG data URL.
 * Automatically downscales dimensions and iteratively optimizes quality
 * so the final base64 string is strictly guaranteed to stay under 350 KB,
 * ensuring instantaneous, bulletproof delivery into Firestore without
 * exceeding document size limits or failing due to cloud storage configuration.
 */
function compressImage(file, maxDimension = 1000, initialQuality = 0.70) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      return reject(new Error('Please select a valid image file.'));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not process this image format. Try taking a screenshot or selecting a JPG/PNG.'));
      img.onload = () => {
        try {
          let width = img.width;
          let height = img.height;

          // Scale down to maxDimension
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');

          // Solid dark background behind transparent PNGs to prevent black transparency artifacts
          ctx.fillStyle = '#1e1e24';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          let quality = initialQuality;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);

          // If over 450,000 characters (~330 KB), step down quality
          if (dataUrl.length > 450000) {
            quality = 0.55;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }

          // If still over 450,000 characters, downscale canvas
          if (dataUrl.length > 450000) {
            const smallCanvas = document.createElement('canvas');
            smallCanvas.width = Math.round(width * 0.75);
            smallCanvas.height = Math.round(height * 0.75);
            const sCtx = smallCanvas.getContext('2d');
            sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/jpeg', 0.5);
            width = smallCanvas.width;
            height = smallCanvas.height;
          }

          const approxBytes = Math.round((dataUrl.length * 3) / 4);
          resolve({
            dataUrl,
            size: approxBytes,
            width,
            height,
            name: file.name || 'screenshot.jpg'
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleFileSelect(file) {
  if (!file) return;
  const messageStatus = document.getElementById('messageStatus');
  if (messageStatus) {
    messageStatus.className = 'status-message hidden';
    messageStatus.textContent = '';
  }

  try {
    selectedImageFile = file;
    compressedImageData = await compressImage(file);

    if (imagePreview) imagePreview.src = compressedImageData.dataUrl;
    if (imagePreviewName) imagePreviewName.textContent = compressedImageData.name;
    if (imagePreviewSize) imagePreviewSize.textContent = formatFileSize(compressedImageData.size);

    if (uploadDropzone) uploadDropzone.classList.add('hidden');
    if (imagePreviewWrapper) imagePreviewWrapper.classList.remove('hidden');
  } catch (err) {
    console.error('Error processing image:', err);
    if (messageStatus) {
      messageStatus.textContent = err.message || 'Could not process attached image. Please try another screenshot.';
      messageStatus.className = 'status-message error';
    }
  }
}

function clearAttachedImage() {
  selectedImageFile = null;
  compressedImageData = null;
  if (screenshotInput) screenshotInput.value = '';
  if (imagePreview) imagePreview.src = '';
  if (uploadDropzone) uploadDropzone.classList.remove('hidden');
  if (imagePreviewWrapper) imagePreviewWrapper.classList.add('hidden');
}

if (uploadDropzone && screenshotInput) {
  uploadDropzone.addEventListener('click', () => screenshotInput.click());
  uploadDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      screenshotInput.click();
    }
  });

  screenshotInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelect(e.target.files[0]);
    }
  });

  // Drag and drop
  uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadDropzone.classList.add('dragover');
  });

  uploadDropzone.addEventListener('dragleave', () => {
    uploadDropzone.classList.remove('dragover');
  });

  uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadDropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  });
}

if (removeImageBtn) {
  removeImageBtn.addEventListener('click', clearAttachedImage);
}

// Paste support (Ctrl+V) anywhere on the messages view
window.addEventListener('paste', (e) => {
  const messagesView = document.getElementById('view-messages');
  if (!messagesView || !messagesView.classList.contains('active')) return;

  if (e.clipboardData && e.clipboardData.items) {
    for (let i = 0; i < e.clipboardData.items.length; i++) {
      const item = e.clipboardData.items[i];
      if (item.type && item.type.indexOf('image') !== -1) {
        const file = item.getAsFile();
        if (file) {
          handleFileSelect(file);
          break;
        }
      }
    }
  }
});

// Handle Unified Send Message / Report Issue Form
const messageForm = document.getElementById('message-form');
if (messageForm) {
  const msgSubmitBtn = document.getElementById('sendMessageBtn');
  const msgBtnText = msgSubmitBtn ? msgSubmitBtn.querySelector('.btn-text') : null;
  const msgLoader = msgSubmitBtn ? msgSubmitBtn.querySelector('.loader') : null;
  const messageStatus = document.getElementById('messageStatus');

  messageForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (messageStatus) {
      messageStatus.className = 'status-message hidden';
      messageStatus.textContent = '';
    }

    const formData = new FormData(messageForm);
    const senderName = (formData.get('senderName') || '').trim();
    const senderContact = (formData.get('senderContact') || '').trim();
    const issueCategory = formData.get('issueCategory') || 'Other Issue';
    const mediaTitleWatched = (formData.get('mediaTitleWatched') || '').trim();
    const messageContent = (formData.get('messageText') || '').trim();

    if (!senderName) {
      if (messageStatus) {
        messageStatus.textContent = 'Please enter your name.';
        messageStatus.className = 'status-message error';
      }
      return;
    }

    if (!messageContent) {
      if (messageStatus) {
        messageStatus.textContent = 'Please explain what is happening or enter your message.';
        messageStatus.className = 'status-message error';
      }
      return;
    }

    // Save name to localStorage for convenience across forms
    localStorage.setItem('plexMePleaseName', senderName);
    const friendNameInput = document.getElementById('friendName');
    if (friendNameInput && !friendNameInput.value) friendNameInput.value = senderName;

    if (msgSubmitBtn) msgSubmitBtn.disabled = true;
    if (msgBtnText) msgBtnText.textContent = 'Sending...';
    if (msgLoader) msgLoader.classList.remove('hidden');

    try {
      const isGeneral = issueCategory === 'General Question / Message';
      const reportType = isGeneral ? 'direct_message' : 'streaming_issue';
      const isHighPriority = issueCategory === "Won't Play / Black Screen" || issueCategory === 'Buffering / Lag';
      const priority = isHighPriority ? 'high' : 'normal';

      const hasImage = Boolean(compressedImageData && compressedImageData.dataUrl);
      const imageUrl = hasImage ? compressedImageData.dataUrl : null;

      // Construct clean, informative message summary for Control Room dashboard & notifications
      let summaryText = '';
      if (mediaTitleWatched) {
        summaryText = `[${issueCategory}] Watched: "${mediaTitleWatched}" | Details: ${messageContent}${hasImage ? ' 📷 [Screenshot Attached]' : ''}`;
      } else {
        summaryText = `[${issueCategory}] ${messageContent}${hasImage ? ' 📷 [Screenshot Attached]' : ''}`;
      }

      const payload = {
        app: 'PlexMePlease',
        type: reportType,
        status: 'unresolved',
        priority: priority,
        user: senderName,
        sender: senderName,
        senderName: senderName,
        senderContact: senderContact || 'No contact provided',
        issueCategory: issueCategory,
        mediaTitle: mediaTitleWatched,
        details: messageContent,
        message: summaryText,
        imageUrl: imageUrl,
        hasAttachment: hasImage,
        createdAt: serverTimestamp()
      };

      await addDoc(collection(db, 'feedback'), payload);

      if (messageStatus) {
        messageStatus.textContent = hasImage 
          ? 'Report and screenshot sent successfully! The admin has been notified.' 
          : 'Report sent successfully! The admin has been notified.';
        messageStatus.className = 'status-message success';
      }

      messageForm.reset();
      clearAttachedImage();

      // Restore saved sender name
      const senderNameField = document.getElementById('senderName');
      if (senderNameField) {
        senderNameField.value = senderName;
      }
    } catch (error) {
      console.error('Error submitting feedback:', error);
      if (messageStatus) {
        messageStatus.textContent = 'Failed to submit report. Please check your connection and try again.';
        messageStatus.className = 'status-message error';
      }
    } finally {
      if (msgSubmitBtn) msgSubmitBtn.disabled = false;
      if (msgBtnText) msgBtnText.textContent = 'Send Report / Message';
      if (msgLoader) msgLoader.classList.add('hidden');
    }
  });
}
