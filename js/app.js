/**
 * QUIZORAA - Main Application Module
 * Handles routing and initialization
 */

// Global page navigation
function showPage(pageId) {
    // Hide all pages
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });

    // Show target page
    const targetPage = document.getElementById(pageId);
    if (targetPage) {
        targetPage.classList.add('active');
    }

    // Reset answer card styles when navigating
    if (pageId === 'host-control') {
        const answersGrid = document.getElementById('host-answers-grid');
        if (answersGrid) {
            answersGrid.querySelectorAll('.answer-card').forEach(card => {
                card.style.transform = '';
                card.style.boxShadow = '';
                card.style.opacity = '';
            });
        }
    }

    // Refresh stats when returning to landing page
    if (pageId === 'landing-page') {
        updateStats();
    }
}

// Play again - reset everything
function playAgain() {
    Storage.clearActiveGame();
    Host.reset();
    Player.reset();
    showPage('landing-page');
    updateStats();
}

// Update landing page stats
async function updateStats() {
    // 1. Get local stats
    const stats = Storage.getStats();
    let displayQuizzes = stats.totalQuizzes;
    let displayPlayers = stats.totalPlayers;
    let displayQuestions = stats.totalQuestions;

    // 2. Try to get global stats if Firebase is ready
    try {
        const globalStats = await Storage.getGlobalStats();
        if (globalStats) {
            displayQuizzes = Math.max(displayQuizzes, globalStats.totalQuizzes || 0);
            displayPlayers = Math.max(displayPlayers, globalStats.totalPlayers || 0);
            displayQuestions = Math.max(displayQuestions, globalStats.totalQuestions || 0);
        }
    } catch (e) {
        console.log("Global stats not available yet");
    }

    const totalQuizzesEl = document.getElementById('total-quizzes');
    const totalPlayersEl = document.getElementById('total-players');
    const totalQuestionsEl = document.getElementById('total-questions');

    if (totalQuizzesEl) animateNumber(totalQuizzesEl, displayQuizzes);
    if (totalPlayersEl) animateNumber(totalPlayersEl, displayPlayers);
    if (totalQuestionsEl) animateNumber(totalQuestionsEl, displayQuestions);
}

// Animate number counting up
function animateNumber(element, target) {
    const duration = 1000;
    const start = parseInt(element.textContent) || 0;
    const increment = (target - start) / (duration / 16);
    let current = start;

    const animate = () => {
        current += increment;
        if ((increment > 0 && current >= target) || (increment < 0 && current <= target)) {
            element.textContent = target;
        } else {
            element.textContent = Math.floor(current);
            requestAnimationFrame(animate);
        }
    };

    if (start !== target) {
        animate();
    }
}

// Add enter key support for inputs
function setupInputListeners() {
    // Quiz title enter to add question
    const quizTitleInput = document.getElementById('quiz-title');
    if (quizTitleInput) {
        quizTitleInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                Host.addQuestion();
            }
        });
    }

    // Player join form
    const pinInput = document.getElementById('game-pin-input');
    const nameInput = document.getElementById('player-name');

    if (pinInput) {
        pinInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                nameInput.focus();
            }
        });

        // Only allow numbers
        pinInput.addEventListener('input', (e) => {
            e.target.value = e.target.value.replace(/[^0-9]/g, '');
        });
    }

    if (nameInput) {
        nameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                Player.joinGame();
            }
        });
    }
}

// Initialize app
function initApp() {
    Storage.init();
    updateStats();
    setupInputListeners();

    // Listen for Firebase being ready to refresh stats/leaderboard
    document.addEventListener('firebase-ready', () => {
        console.log('Main App: Firebase is ready, refreshing stats...');
        updateStats();
        displayGlobalLeaderboard();
    });

    // Check for active game and handle reconnection (Async check)
    (async () => {
        try {
            const activeGame = await Storage.getActiveGame();
            if (activeGame && activeGame.status === 'waiting' && !Storage.getPlayerId()) {
                // Host logic handles state in Host module. 
            }
        } catch (e) {
            console.log('Storage check skipped');
        }
    })();

    console.log('🧠 Quizoraa initialized!');
}

// Display global leaderboard from Firestore
async function displayGlobalLeaderboard() {
    const listEl = document.getElementById('global-leaderboard-list');
    if (!listEl) return;

    try {
        const globalScores = await Storage.getGlobalLeaderboard(10);

        if (globalScores.length === 0) {
            listEl.innerHTML = '<div class="no-global">No global scores yet. Be the first!</div>';
            return;
        }

        listEl.innerHTML = globalScores.map((player, idx) => `
            <div class="leaderboard-item global-item">
                <span class="rank">#${idx + 1}</span>
                <span class="name">${player.avatar} ${player.name}</span>
                <span class="score">${player.score.toLocaleString()}</span>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error displaying global leaderboard:', error);
        listEl.innerHTML = '<div class="error-global">Failed to load global scores.</div>';
    }
}

// Run on DOM ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
