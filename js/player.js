/**
 * QUIZORAA - Player Module
 * Handles player-specific functionality (Async & Real-time)
 */

const Player = {
    currentPlayer: null,
    hasAnswered: false,
    gameListener: null,
    lastQuestionIndex: -1,

    // Join a game with PIN and name
    async joinGame() {
        const pin = document.getElementById('game-pin-input').value.trim();
        const name = document.getElementById('player-name').value.trim();
        const errorEl = document.getElementById('join-error');
        const joinBtn = document.querySelector('.btn-join');

        // Validate PIN
        if (!pin || pin.length !== 6) {
            errorEl.textContent = 'Please enter a valid 6-digit PIN';
            return;
        }

        // Validate name
        if (!name || name.length < 2) {
            errorEl.textContent = 'Please enter a name (at least 2 characters)';
            return;
        }

        joinBtn.disabled = true;
        joinBtn.textContent = 'Connecting...';
        errorEl.textContent = '';

        try {
            console.log("QUIZORAA LOG V3: Starting join process for PIN:", pin);

            // TIMEOUT PROTECTION: Force a result after 5 seconds globally for the UI
            // This ensures the button never spins forever
            const status = await Promise.race([
                Storage.checkGameStatus(pin),
                new Promise(resolve => setTimeout(() => resolve('TIMEOUT_UI'), 5000))
            ]);

            console.log("QUIZORAA LOG: Game status result:", status);

            if (status === 'TIMEOUT_UI') {
                console.warn("QUIZORAA LOG: Join timed out at UI level");
                // Fallback check
                const localGame = Storage.getActiveGameSync();
                if (localGame && localGame.pin === pin) {
                    // Proceed if found locally
                } else {
                    throw new Error('Connection timed out. Game not found locally.');
                }
            } else if (!status) {
                throw new Error('Game not found. Please check the PIN.');
            } else if (status !== 'waiting' && status !== 'TIMEOUT_UI') {
                // Check if status is valid (firebase might return object or string)
                // If it's an object (firebase snapshot value), it might be the status string or object containing it
                const statusStr = (typeof status === 'object' && status.status) ? status.status : status;
                if (statusStr !== 'waiting') {
                    throw new Error('This game has already started or finished.');
                }
            }

            // OPTIMIZATION: Optimistic Join (Instant Feedback)
            // 1. Create player locally
            const avatar = Storage.getRandomAvatar();
            this.currentPlayer = {
                id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                name: name,
                score: 0,
                answers: [],
                avatar: avatar
            };

            // 2. Show Waiting Screen IMMEDIATELY (0ms perceived latency)
            document.getElementById('waiting-player-name').textContent = this.currentPlayer.name;
            document.getElementById('player-avatar').textContent = this.currentPlayer.avatar;
            showPage('player-waiting');

            // 3. Start listening
            this.startGameListener(pin);

            // 4. Save to DB in background
            Storage.addPlayer(this.currentPlayer, pin).catch(err => {
                console.error("Join failed:", err);
                alert("Connection failed. Please try again.");
                showPage('landing-page');
                // Reset UI state if needed
            });

        } catch (err) {
            console.error(err);
            errorEl.textContent = err.message || 'Failed to join game.';
            joinBtn.disabled = false;
            joinBtn.textContent = 'Join Game';
        }
    },

    // Listen for game updates
    startGameListener(pin) {
        if (this.gameListener) Storage.offGameUpdate();

        this.gameListener = Storage.onGameUpdate(pin, (game) => {
            if (!game) {
                // Game deleted or ended abruptly
                this.stopListening();
                showPage('landing-page');
                alert('Game ended by host.');
                return;
            }

            // Handle game state changes
            if (game.status === 'playing') {
                // Game starting...
            }

            if (game.status === 'question') {
                // New question
                if (game.currentQuestionIndex !== this.lastQuestionIndex) {
                    this.lastQuestionIndex = game.currentQuestionIndex;
                    this.showQuestion(game);
                }
            } else if (game.status === 'result') {
                // Show result if we haven't already
                if (!this.hasAnswered) {
                    this.showResult(false, 0); // Time out / no answer
                    this.hasAnswered = true;
                }
            } else if (game.status === 'finished') {
                this.stopListening();
                this.showPlayerFinalResult();
            }
        });

        // Fallback polling for BOTH Local and Global (Safety Net)
        // This ensures that if the realtime listener drops, we still catch the game start/next question
        this.fallbackPollInterval = setInterval(async () => {
            const game = await Storage.getActiveGame();
            if (!game) return;

            // Handle Question Change
            if (game.status === 'question' && game.currentQuestionIndex !== this.lastQuestionIndex) {
                console.log("QUIZORAA LOG: Polling caught question change");
                this.lastQuestionIndex = game.currentQuestionIndex;
                this.showQuestion(game);
            }
            // Handle Game Finish
            else if (game.status === 'finished') {
                clearInterval(this.fallbackPollInterval);
                this.showPlayerFinalResult();
            }
            // Handle Game Start (Waiting -> Playing) if specific logic needed

        }, 3000); // 3 seconds poll
    },

    // stop listening
    stopListening() {
        Storage.offGameUpdate();
        if (this.fallbackPollInterval) clearInterval(this.fallbackPollInterval);
    },

    // Show current question to player
    showQuestion(game) {
        this.hasAnswered = false;
        const question = game.questions[game.currentQuestionIndex];

        // Update display
        document.getElementById('player-question-text').textContent = question.text;

        // Update current score
        const players = game.players ? Object.values(game.players) : [];
        const player = players.find(p => p.id === this.currentPlayer.id);
        if (player) {
            document.getElementById('player-score').textContent = player.score.toLocaleString();
            this.currentPlayer = player;
        }

        // Update answer buttons
        const answersGrid = document.getElementById('player-answers-grid');
        const answerBtns = answersGrid.querySelectorAll('.answer-btn');
        answerBtns.forEach((btn, idx) => {
            btn.querySelector('.answer-text').textContent = question.answers[idx];
            btn.disabled = false;
            btn.classList.remove('selected', 'correct', 'incorrect');
        });

        showPage('player-game');

        // Start local timer sync
        const timerEl = document.getElementById('player-timer');
        const timerCircle = document.getElementById('player-timer-circle');

        Quiz.startTimer(
            question.timeLimit,
            (remaining) => {
                timerEl.textContent = remaining;
                if (remaining <= 5) {
                    timerCircle.classList.add('warning');
                } else {
                    timerCircle.classList.remove('warning');
                }
            },
            () => {
                timerCircle.classList.remove('warning');
                if (!this.hasAnswered) {
                    // Time's up, no answer
                    this.showResult(false, 0);
                    this.hasAnswered = true;
                }
            }
        );
    },

    // Handle answer selection
    async selectAnswer(answerIndex) {
        if (this.hasAnswered) return;
        this.hasAnswered = true;

        // Visual feedback immediately
        const answersGrid = document.getElementById('player-answers-grid');
        const answerBtns = answersGrid.querySelectorAll('.answer-btn');
        answerBtns.forEach((btn, idx) => {
            btn.disabled = true;
            if (idx === answerIndex) {
                btn.classList.add('selected');
            }
        });

        Quiz.stopTimer();

        const game = await Storage.getActiveGame();
        const question = game.questions[game.currentQuestionIndex];
        const timeRemaining = Quiz.getTimeRemaining();
        const totalTime = Quiz.getTotalTime();

        // Check if correct
        const isCorrect = answerIndex === question.correctAnswer;
        const score = Quiz.calculateScore(isCorrect, timeRemaining, totalTime || question.timeLimit);

        // Update player score in DB
        await Storage.updatePlayerScore(
            this.currentPlayer.id,
            score,
            answerIndex,
            timeRemaining,
            isCorrect
        );

        // Also submit answer record
        await Storage.submitAnswer(game.pin, this.currentPlayer.id, game.currentQuestionIndex, answerIndex, timeRemaining);

        // Update local player data object reference
        this.currentPlayer.score += score;

        // Show result after brief delay
        setTimeout(() => {
            this.showResult(isCorrect, score);
        }, 500);
    },

    // Show result after answering
    showResult(isCorrect, scoreEarned) {
        const resultCard = document.getElementById('result-card');
        const resultIcon = document.getElementById('result-icon');
        const resultTitle = document.getElementById('result-title');
        const pointsEarned = document.getElementById('points-earned');
        const resultTotalScore = document.getElementById('result-total-score');

        resultCard.className = 'result-card glass-card ' + (isCorrect ? 'correct' : 'incorrect');
        resultIcon.textContent = isCorrect ? '✓' : '✗';
        resultTitle.textContent = isCorrect ? 'Correct!' : 'Wrong!';
        resultTitle.style.color = isCorrect ? '#22c55e' : '#ef4444';

        pointsEarned.querySelector('.points-value').textContent =
            (isCorrect ? '+' : '') + scoreEarned.toLocaleString();
        pointsEarned.querySelector('.points-value').style.color =
            isCorrect ? '#22c55e' : '#ef4444';

        resultTotalScore.textContent = this.currentPlayer.score.toLocaleString();

        showPage('player-result');
    },

    // Show final result for player
    async showPlayerFinalResult() {
        const leaderboard = await Storage.getLeaderboard();
        const playerRank = leaderboard.findIndex(p => p.id === this.currentPlayer.id) + 1;

        // Update podium
        for (let i = 1; i <= 3; i++) {
            const podium = document.getElementById(`podium-${i}`);
            const player = leaderboard[i - 1];

            if (player) {
                podium.querySelector('.podium-name').textContent = player.name;
                podium.querySelector('.podium-score').textContent = player.score.toLocaleString();
            }
        }

        // Update full list
        const listEl = document.getElementById('leaderboard-list');
        listEl.innerHTML = leaderboard.map((player, idx) => `
            <div class="leaderboard-item ${player.id === this.currentPlayer.id ? 'highlight' : ''}">
                <span class="rank">#${idx + 1}</span>
                <span class="name">${player.avatar} ${player.name}</span>
                <span class="score">${player.score.toLocaleString()}</span>
            </div>
        `).join('');

        showPage('leaderboard');

        // Save score to global leaderboard (Firestore)
        if (this.currentPlayer && this.currentPlayer.score > 0) {
            Storage.saveGlobalScore(
                this.currentPlayer.name,
                this.currentPlayer.score,
                this.currentPlayer.avatar
            );
        }

        // Display global leaderboard
        if (typeof displayGlobalLeaderboard === 'function') {
            displayGlobalLeaderboard();
        }

        // Create confetti for top 3
        if (playerRank <= 3) {
            Host.createConfetti();
        }
    },

    // Reset player state
    reset() {
        this.currentPlayer = null;
        this.hasAnswered = false;
        this.lastQuestionIndex = -1;
        this.stopListening();
        document.getElementById('game-pin-input').value = '';
        document.getElementById('player-name').value = '';
        const errorEl = document.getElementById('join-error');
        if (errorEl) errorEl.textContent = '';
        const joinBtn = document.querySelector('.btn-join');
        if (joinBtn) {
            joinBtn.disabled = false;
            joinBtn.textContent = 'Join Game';
        }
    }
};

// Global function for HTML onclick handler
function selectAnswer(index) {
    Player.selectAnswer(index);
}

function joinGame() {
    Player.joinGame();
}
