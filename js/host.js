/**
 * QUIZORAA - Host Module
 * Handles host-specific functionality (Async & Real-time)
 */

const Host = {
    questionCount: 0,
    gameListener: null,

    // Add a new question to the form
    addQuestion() {
        this.questionCount++;
        const questionsList = document.getElementById('questions-list');

        const questionHTML = `
            <div class="question-item" data-question="${this.questionCount}" id="question-${this.questionCount}">
                <div class="question-header">
                    <span class="question-number">Question ${this.questionCount}</span>
                    <button class="delete-question" onclick="Host.deleteQuestion(${this.questionCount})">🗑️</button>
                </div>
                <input type="text" class="question-input" placeholder="Enter your question..." id="q-${this.questionCount}-text">
                <div class="answers-inputs">
                    <div class="answer-input-group">
                        <input type="radio" name="correct-${this.questionCount}" value="0">
                        <input type="text" placeholder="Answer A" id="q-${this.questionCount}-a0">
                    </div>
                    <div class="answer-input-group">
                        <input type="radio" name="correct-${this.questionCount}" value="1">
                        <input type="text" placeholder="Answer B" id="q-${this.questionCount}-a1">
                    </div>
                    <div class="answer-input-group">
                        <input type="radio" name="correct-${this.questionCount}" value="2">
                        <input type="text" placeholder="Answer C" id="q-${this.questionCount}-a2">
                    </div>
                    <div class="answer-input-group">
                        <input type="radio" name="correct-${this.questionCount}" value="3">
                        <input type="text" placeholder="Answer D" id="q-${this.questionCount}-a3">
                    </div>
                </div>
                <div class="question-settings">
                    <label>
                        ⏱️ Time Limit:
                        <select id="q-${this.questionCount}-time">
                            <option value="10">10 seconds</option>
                            <option value="20" selected>20 seconds</option>
                            <option value="30">30 seconds</option>
                            <option value="45">45 seconds</option>
                            <option value="60">60 seconds</option>
                        </select>
                    </label>
                </div>
            </div>
        `;

        questionsList.insertAdjacentHTML('beforeend', questionHTML);
        this.updateCreateButton();

        // Scroll to new question
        document.getElementById(`question-${this.questionCount}`).scrollIntoView({ behavior: 'smooth' });
    },

    // Delete a question
    deleteQuestion(questionNum) {
        const questionEl = document.getElementById(`question-${questionNum}`);
        if (questionEl) {
            questionEl.remove();
            this.renumberQuestions();
            this.updateCreateButton();
        }
    },

    // Renumber questions after deletion
    renumberQuestions() {
        const questions = document.querySelectorAll('.question-item');
        questions.forEach((q, index) => {
            const num = index + 1;
            q.querySelector('.question-number').textContent = `Question ${num}`;
        });
    },

    // Update create button state
    updateCreateButton() {
        const btn = document.querySelector('.btn-create-quiz');
        const questions = document.querySelectorAll('.question-item');
        btn.disabled = questions.length === 0;
    },

    // Gather quiz data from form
    gatherQuizData() {
        const title = document.getElementById('quiz-title').value.trim();
        const questionItems = document.querySelectorAll('.question-item');
        const questions = [];

        questionItems.forEach((item, index) => {
            const questionNum = index + 1;
            const inputs = item.querySelectorAll('input[type="text"]');
            const radios = item.querySelectorAll('input[type="radio"]');
            const timeSelect = item.querySelector('select');

            const text = inputs[0].value.trim();
            const answers = [
                inputs[1].value.trim(),
                inputs[2].value.trim(),
                inputs[3].value.trim(),
                inputs[4].value.trim()
            ];

            let correctAnswer = null;
            radios.forEach((radio, idx) => {
                if (radio.checked) correctAnswer = idx;
            });

            questions.push({
                text,
                answers,
                correctAnswer,
                timeLimit: parseInt(timeSelect.value)
            });
        });

        return { title, questions };
    },

    // Create quiz and generate PIN
    async createQuiz() {
        const quizData = this.gatherQuizData();
        const validation = Quiz.validateQuiz(quizData);

        if (!validation.valid) {
            alert(validation.error);
            return;
        }

        const btn = document.querySelector('.btn-create-quiz');
        btn.textContent = 'Creating...';
        btn.disabled = true;

        try {
            // Generate PIN and save quiz
            const pin = Storage.generatePIN();
            const quiz = {
                ...quizData,
                pin,
                createdAt: Date.now()
            };

            // OPTIMIZATION: Show Lobby IMMEDIATELY (Optimistic UI)
            // We don't wait for the cloud save to complete
            document.getElementById('game-pin').textContent = pin;
            showPage('host-lobby');

            // Save to database in the background
            // This ensures the Host doesn't wait
            Promise.all([
                Storage.saveQuiz(quiz),
                Storage.saveActiveGame(Quiz.createGameState(quiz))
            ]).catch(err => {
                console.error('Background save failed:', err);
                alert('Warning: Connection too slow. Players might have trouble joining immediately.');
            });

            // Start listening for players
            this.startLobbyListener(pin);

        } catch (error) {
            console.error(error);
            alert('Failed to create quiz. Please try again.');
            btn.textContent = 'Generate Quiz PIN';
            btn.disabled = false;
        }
    },

    // Listen for lobbying updates (players joining)
    startLobbyListener(pin) {
        if (this.gameListener) Storage.offGameUpdate();

        this.gameListener = Storage.onGameUpdate(pin, (game) => {
            if (game) {
                // Determine if we need to update UI based on state
                if (game.status === 'waiting') {
                    this.updatePlayersDisplay(game);
                } else if (game.status === 'finished') {
                    // Just in case host reconnects to finished game
                    this.showFinalLeaderboard();
                }
            }
        });

        // Initial Load (Instant)
        this.updatePlayersDisplay(Storage.getActiveGameSync());

        // Fallback polling for BOTH Local and Global
        // This ensures host sees players even if realtime listener fails
        this.fallbackPollInterval = setInterval(async () => {
            const game = await Storage.getActiveGame();
            if (game && game.status === 'waiting') {
                this.updatePlayersDisplay(game);
            }
        }, 3000); // 3 seconds poll
    },

    // Update players display in lobby
    updatePlayersDisplay(game) {
        const playersGrid = document.getElementById('players-list');
        const noPlayersMsg = document.getElementById('no-players-msg');
        const startBtn = document.getElementById('start-game-btn');

        const players = game && game.players ? Object.values(game.players) : [];

        if (players.length > 0) {
            noPlayersMsg.style.display = 'none';
            playersGrid.innerHTML = players.map(p =>
                `<div class="player-tag">${p.avatar} ${p.name}</div>`
            ).join('');
            startBtn.disabled = false;
        } else {
            noPlayersMsg.style.display = 'block';
            playersGrid.innerHTML = '';
            startBtn.disabled = true;
        }
    },

    // Start the game
    async startGame() {
        if (this.fallbackPollInterval) clearInterval(this.fallbackPollInterval);

        const game = await Storage.getActiveGame();
        if (game) {
            // Update status
            await Storage.updateGameStatus(game.pin, 'playing', { startTime: Date.now() });

            // Move to first question
            this.showNextQuestion();
        }
    },

    // Show next question (for host)
    async showNextQuestion() {
        const game = await Storage.getActiveGame();

        // Logic to move to next question
        const nextIndex = game.currentQuestionIndex + 1;

        if (nextIndex >= game.questions.length) {
            await Storage.updateGameStatus(game.pin, 'finished');
            this.showFinalLeaderboard();
            return;
        }

        const question = game.questions[nextIndex];

        // Update game state
        await Storage.updateActiveGame({
            currentQuestionIndex: nextIndex,
            status: 'question',
            questionStartTime: Date.now()
        });

        // Update host display
        document.getElementById('host-question-counter').textContent =
            `Question ${nextIndex + 1}/${game.questions.length}`;
        document.getElementById('host-question-text').textContent = question.text;

        const answersGrid = document.getElementById('host-answers-grid');
        const answerCards = answersGrid.querySelectorAll('.answer-card');
        question.answers.forEach((answer, idx) => {
            answerCards[idx].querySelector('.answer-text').textContent = answer;
        });

        document.getElementById('answers-count').textContent = '0';
        document.getElementById('next-question-btn').style.display = 'none';

        showPage('host-control');

        // Reset answer card styles
        answerCards.forEach(card => {
            card.style.transform = '';
            card.style.boxShadow = '';
            card.style.opacity = '';
        });

        // Start timer
        const timerEl = document.getElementById('host-timer');
        const timerCircle = document.getElementById('host-timer-circle');

        Quiz.startTimer(
            question.timeLimit,
            (remaining) => {
                timerEl.textContent = remaining;
                if (remaining <= 5) {
                    timerCircle.classList.add('warning');
                } else {
                    timerCircle.classList.remove('warning');
                }
                // We don't update answers count here, the listener does that
            },
            async () => {
                // Timer ended
                timerCircle.classList.remove('warning');
                await this.showQuestionResult();
            }
        );

        // Listen for answers (real-time answer counts)
        this.trackAnswers(game.pin, game.players.length);
    },

    // Track answers during a question
    trackAnswers(pin, totalPlayers) {
        // Since we are already listening to the game object in startLobbyListener -> onGameUpdate
        // we can just check the game state updates there.
        // However, for cleaner code, let's keep the listener active and just handle the updates.

        // The game listener logic needs to be robust:
        if (this.gameListener) Storage.offGameUpdate(); // Reset to attach new logic if needed, or re-use?

        // Re-attach with game-play logic
        this.gameListener = Storage.onGameUpdate(pin, (game) => {
            if (!game) return;

            // Check answers count for current question
            const currentQIndex = game.currentQuestionIndex;
            let answeredCount = 0;
            const players = game.players ? Object.values(game.players) : [];

            players.forEach(p => {
                if (p.answers && p.answers.some(a => a.questionIndex === currentQIndex)) {
                    answeredCount++;
                }
            });

            const countEl = document.getElementById('answers-count');
            if (countEl) countEl.textContent = answeredCount;

            // If all answered, stop timer early
            if (answeredCount >= players.length && game.status === 'question') {
                Quiz.stopTimer();
                this.showQuestionResult(); // This will trigger once
            }
        });
    },

    // Show result after question ends
    async showQuestionResult() {
        Quiz.stopTimer(); // Ensure timer is stopped

        const game = await Storage.getActiveGame();
        const question = game.questions[game.currentQuestionIndex];

        // Update status to 'result' so players see result screen
        if (game.status !== 'result') {
            await Storage.updateGameStatus(game.pin, 'result');
        }

        // Highlight correct answer
        const answersGrid = document.getElementById('host-answers-grid');
        const answerCards = answersGrid.querySelectorAll('.answer-card');
        answerCards.forEach((card, idx) => {
            if (idx === question.correctAnswer) {
                card.style.transform = 'scale(1.05)';
                card.style.boxShadow = '0 0 30px rgba(34, 197, 94, 0.5)';
            } else {
                card.style.opacity = '0.5';
            }
        });

        // Show next button
        const nextBtn = document.getElementById('next-question-btn');
        nextBtn.style.display = 'block';

        if (game.currentQuestionIndex >= game.questions.length - 1) {
            nextBtn.textContent = 'Show Final Results 🏆';
        } else {
            nextBtn.textContent = 'Next Question →';
        }
    },

    // Show scoreboard between questions
    async showScoreboard() {
        const leaderboard = await Storage.getLeaderboard();
        const scoreboardList = document.getElementById('scoreboard-list');

        scoreboardList.innerHTML = leaderboard.slice(0, 10).map((player, idx) => `
            <div class="scoreboard-item ${idx < 3 ? 'rank-' + (idx + 1) : ''}" style="animation-delay: ${idx * 0.1}s">
                <div class="rank-badge">${idx + 1}</div>
                <div class="player-info">
                    <span class="player-name-score">${player.avatar} ${player.name}</span>
                </div>
                <span class="player-points">${player.score.toLocaleString()}</span>
            </div>
        `).join('');

        showPage('scoreboard');
    },

    // Show final leaderboard
    async showFinalLeaderboard() {
        const game = await Storage.getActiveGame();
        const leaderboard = await Storage.getLeaderboard();

        if (game) {
            // Save full game result to Firestore for history/analytics
            const gameSummary = {
                title: game.quizTitle,
                pin: game.pin,
                playerCount: leaderboard.length,
                topScorers: leaderboard.slice(0, 5).map(p => ({
                    name: p.name,
                    score: p.score,
                    avatar: p.avatar
                })),
                finishedAt: Date.now()
            };
            Storage.saveGameResult(game.pin, gameSummary);
        }

        // Update podium
        for (let i = 1; i <= 3; i++) {
            const podium = document.getElementById(`podium-${i}`);
            const player = leaderboard[i - 1];

            if (player) {
                podium.querySelector('.podium-name').textContent = player.name;
                podium.querySelector('.podium-score').textContent = player.score.toLocaleString();
            } else {
                podium.querySelector('.podium-name').textContent = '-';
                podium.querySelector('.podium-score').textContent = '0';
            }
        }

        // Update full list
        const listEl = document.getElementById('leaderboard-list');
        listEl.innerHTML = leaderboard.map((player, idx) => `
            <div class="leaderboard-item">
                <span class="rank">#${idx + 1}</span>
                <span class="name">${player.avatar} ${player.name}</span>
                <span class="score">${player.score.toLocaleString()}</span>
            </div>
        `).join('');

        showPage('leaderboard');
        this.createConfetti();

        // Display global leaderboard
        if (typeof displayGlobalLeaderboard === 'function') {
            displayGlobalLeaderboard();
        }
    },

    // Create confetti effect
    createConfetti() {
        const container = document.getElementById('confetti');
        container.innerHTML = '';

        const colors = ['#8b5cf6', '#ec4899', '#3b82f6', '#ffd700', '#22c55e', '#f59e0b'];

        for (let i = 0; i < 100; i++) {
            const confetti = document.createElement('div');
            confetti.className = 'confetti';
            confetti.style.left = Math.random() * 100 + '%';
            confetti.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
            confetti.style.animationDelay = Math.random() * 3 + 's';
            confetti.style.animationDuration = (Math.random() * 2 + 2) + 's';
            container.appendChild(confetti);
        }
    },

    // Reset host state
    reset() {
        this.questionCount = 0;
        Storage.offGameUpdate();
        if (this.fallbackPollInterval) clearInterval(this.fallbackPollInterval);

        document.getElementById('questions-list').innerHTML = '';
        document.getElementById('quiz-title').value = '';
        this.updateCreateButton();
    }
};

// Global functions for HTML onclick handlers
function addQuestion() {
    Host.addQuestion();
}

function createQuiz() {
    Host.createQuiz();
}

function startGame() {
    Host.startGame();
}

function nextQuestion() {
    Host.showNextQuestion();
}

function continueGame() {
    Host.showNextQuestion();
}
