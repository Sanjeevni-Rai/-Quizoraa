/**
 * QUIZORAA - Storage Module (Global Multiplayer Edition)
 * Uses Firebase for real-time sync, falls back to localStorage
 */

const Storage = {
    KEYS: {
        QUIZZES: 'quizoraa_quizzes',
        ACTIVE_GAME: 'quizoraa_active_game',
        STATS: 'quizoraa_stats',
        CURRENT_PIN: 'quizoraa_current_pin',
        PLAYER_ID: 'quizoraa_player_id'
    },

    currentGamePin: null,
    gameUpdateCallback: null,
    gameRef: null,

    // Initialize storage
    init() {
        if (!localStorage.getItem(this.KEYS.STATS)) {
            this.saveStats({ totalQuizzes: 0, totalPlayers: 0, totalQuestions: 0 });
        }
        if (!localStorage.getItem(this.KEYS.QUIZZES)) {
            localStorage.setItem(this.KEYS.QUIZZES, JSON.stringify({}));
        }

        // Try to initialize Firebase
        if (typeof initFirebase === 'function') {
            initFirebase();
        }
    },

    // Generate unique 6-digit PIN
    generatePIN() {
        let pin;
        do {
            pin = Math.floor(100000 + Math.random() * 900000).toString();
        } while (false); // Firebase handles uniqueness
        return pin;
    },

    // Save a new quiz (Firebase + localStorage)
    async saveQuiz(quiz) {
        // 1. Save to localStorage FIRST (guarantees local availability)
        const quizzes = this.getAllQuizzes();
        quizzes[quiz.pin] = quiz;
        localStorage.setItem(this.KEYS.QUIZZES, JSON.stringify(quizzes));

        // 2. Update stats LOCALLY immediately
        const stats = this.getStats();
        stats.totalQuizzes++;
        stats.totalQuestions += quiz.questions.length;
        this.saveStats(stats);
        console.log("QUIZORAA LOG: Stats updated locally", stats);

        // 3. Save to Firebase if available (with timeout protection)
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), 5000));
            try {
                const result = await Promise.race([
                    FirebaseDB.saveQuiz(quiz),
                    timeout
                ]);
                if (result === 'timeout') {
                    console.warn("QUIZORAA LOG: Firebase saveQuiz timed out");
                }
            } catch (e) {
                console.warn("QUIZORAA LOG: Firebase saveQuiz failed", e);
            }
        }
    },

    // Get all quizzes (local only)
    getAllQuizzes() {
        return JSON.parse(localStorage.getItem(this.KEYS.QUIZZES) || '{}');
    },

    // Get quiz by PIN (tries Firebase first)
    async getQuizByPIN(pin) {
        // Try Firebase first
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            const firebaseQuiz = await FirebaseDB.getQuizByPIN(pin);
            if (firebaseQuiz) return firebaseQuiz;
        }

        // Fall back to localStorage
        const quizzes = this.getAllQuizzes();
        return quizzes[pin] || null;
    },

    // Synchronous version for backward compatibility
    getQuizByPINSync(pin) {
        const quizzes = this.getAllQuizzes();
        return quizzes[pin] || null;
    },

    // Delete quiz
    async deleteQuiz(pin) {
        const quizzes = this.getAllQuizzes();
        delete quizzes[pin];
        localStorage.setItem(this.KEYS.QUIZZES, JSON.stringify(quizzes));

        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            await FirebaseDB.deleteGame(pin);
        }
    },

    // Save active game state
    async saveActiveGame(gameState) {
        localStorage.setItem(this.KEYS.ACTIVE_GAME, JSON.stringify(gameState));
        this.currentGamePin = gameState.pin;
        localStorage.setItem(this.KEYS.CURRENT_PIN, gameState.pin);

        // Save to Firebase if available
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            await FirebaseDB.saveActiveGame(gameState);
        }
    },

    // Get active game state
    async getActiveGame(pin = null) {
        const targetPin = pin || this.currentGamePin || localStorage.getItem(this.KEYS.CURRENT_PIN);

        // Try Firebase first
        if (targetPin && typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            const game = await FirebaseDB.getActiveGame(targetPin);
            if (game) return game;
        }

        // Fall back to localStorage
        return JSON.parse(localStorage.getItem(this.KEYS.ACTIVE_GAME) || 'null');
    },

    // Synchronous version for backward compatibility
    getActiveGameSync() {
        return JSON.parse(localStorage.getItem(this.KEYS.ACTIVE_GAME) || 'null');
    },

    // Clear active game
    clearActiveGame() {
        localStorage.removeItem(this.KEYS.ACTIVE_GAME);
        localStorage.removeItem(this.KEYS.CURRENT_PIN);
        this.currentGamePin = null;
        if (this.gameRef) {
            if (typeof FirebaseDB !== 'undefined') {
                FirebaseDB.offGameUpdate(this.gameRef);
            }
            this.gameRef = null;
        }
    },

    // Update active game
    async updateActiveGame(updates) {
        const game = await this.getActiveGame();
        if (game) {
            Object.assign(game, updates);
            await this.saveActiveGame(game);
        }
        return game;
    },

    // Check game status (Lightweight)
    async checkGameStatus(pin) {
        console.log("QUIZORAA LOG: checkGameStatus called for", pin);

        // 1. Check Local Storage FIRST (Instant)
        const localGame = this.getActiveGameSync();
        if (localGame && localGame.pin === pin) {
            console.log("QUIZORAA LOG: Found game locally!", localGame.status);
            return localGame.status;
        }

        // 2. Check Remote (Fallback)
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            console.log("QUIZORAA LOG: checking remote (Firebase)...");
            // Create a timeout promise (shorter for faster failover)
            const timeout = new Promise((resolve) => {
                setTimeout(() => resolve('timeout'), 5000); // 5 sec timeout
            });

            // Race Firebase against timeout
            try {
                const status = await Promise.race([
                    FirebaseDB.checkGameStatus(pin),
                    timeout
                ]);

                if (status === 'timeout') {
                    console.warn('QUIZORAA LOG: Firebase check timed out');
                    return null; // Don't fall back to local again, we already checked
                } else {
                    console.log("QUIZORAA LOG: Firebase returned status:", status);
                    return status;
                }
            } catch (e) {
                console.warn('QUIZORAA LOG: Firebase check failed:', e);
            }
        }

        return null;
    },

    // Add player to game (Firebase-enabled)
    async addPlayer(playerNameOrObj, pin = null) {
        const targetPin = pin || this.currentGamePin || localStorage.getItem(this.KEYS.CURRENT_PIN);

        let player;
        if (typeof playerNameOrObj === 'object') {
            player = playerNameOrObj;
        } else {
            player = {
                id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                name: playerNameOrObj,
                score: 0,
                answers: [],
                avatar: this.getRandomAvatar()
            };
        }

        // Save player ID locally
        localStorage.setItem(this.KEYS.PLAYER_ID, player.id);

        // Try Firebase first (Non-blocking / Background)
        if (targetPin && typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            // We do NOT await this for the UI flow. We let it sync in background.
            // This ensures "Instant Join" even if network is slow.
            FirebaseDB.addPlayer(targetPin, player)
                .then(() => console.log("QUIZORAA LOG: Player synced to Firebase"))
                .catch(err => console.warn("QUIZORAA LOG: Background sync failed", err));
        }

        // Also update localStorage - THIS IS CRITICAL AND MUST HAPPEN
        const game = JSON.parse(localStorage.getItem(this.KEYS.ACTIVE_GAME) || 'null');
        if (game) {
            game.players.push(player);
            localStorage.setItem(this.KEYS.ACTIVE_GAME, JSON.stringify(game));
        }

        // Update stats
        const stats = this.getStats();
        stats.totalPlayers++;
        this.saveStats(stats);

        return player;
    },

    // Get current player ID
    getPlayerId() {
        return localStorage.getItem(this.KEYS.PLAYER_ID);
    },

    // Get random avatar emoji
    getRandomAvatar() {
        const avatars = ['😎', '🤓', '🧐', '🤩', '😺', '🦊', '🐼', '🦄', '🐸', '🦉', '🐙', '🤖', '👾', '🎮', '🚀'];
        return avatars[Math.floor(Math.random() * avatars.length)];
    },

    // Listen for real-time game updates
    onGameUpdate(pin, callback) {
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            this.gameRef = FirebaseDB.onGameUpdate(pin, callback);
            this.gameUpdateCallback = callback;
            return this.gameRef;
        }
        return null;
    },

    // Stop listening for updates
    offGameUpdate() {
        if (this.gameRef && typeof FirebaseDB !== 'undefined') {
            FirebaseDB.offGameUpdate(this.gameRef);
            this.gameRef = null;
            this.gameUpdateCallback = null;
        }
    },

    // Submit player answer
    async submitAnswer(pin, playerId, questionIndex, answerIndex, timeRemaining) {
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            await FirebaseDB.submitAnswer(pin, playerId, questionIndex, answerIndex, timeRemaining);
        }
    },

    // Update player score
    async updatePlayerScore(playerId, scoreToAdd, answerIndex, timeRemaining, isCorrect) {
        const game = await this.getActiveGame();
        if (game) {
            const player = game.players.find(p => p.id === playerId);
            if (player) {
                // 1. Update Locally (Instant Feedback)
                player.score += scoreToAdd;
                const answerRecord = {
                    questionIndex: game.currentQuestionIndex,
                    answerIndex,
                    timeRemaining,
                    isCorrect,
                    scoreEarned: scoreToAdd
                };
                player.answers.push(answerRecord);

                // Save local state only (Storage) to keep UI in sync
                // We do NOT call saveActiveGame() which would overwrite remote state
                localStorage.setItem(this.KEYS.ACTIVE_GAME, JSON.stringify(game));

                // 2. Update Remote Atomically (Safe)
                if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
                    await FirebaseDB.updatePlayerScore(game.pin, playerId, scoreToAdd, answerRecord);
                }

                return player;
            }
        }
        return null;
    },

    // Update game status
    async updateGameStatus(pin, status, additionalData = {}) {
        if (typeof FirebaseDB !== 'undefined' && isFirebaseEnabled()) {
            await FirebaseDB.updateGameStatus(pin, status, additionalData);
        }

        // Also update locally
        const game = JSON.parse(localStorage.getItem(this.KEYS.ACTIVE_GAME) || 'null');
        if (game) {
            game.status = status;
            Object.assign(game, additionalData);
            localStorage.setItem(this.KEYS.ACTIVE_GAME, JSON.stringify(game));
        }
    },

    // Get stats
    getStats() {
        return JSON.parse(localStorage.getItem(this.KEYS.STATS) || '{"totalQuizzes":0,"totalPlayers":0,"totalQuestions":0}');
    },

    // Save stats
    saveStats(stats) {
        localStorage.setItem(this.KEYS.STATS, JSON.stringify(stats));
    },

    // Get sorted leaderboard
    async getLeaderboard(pin = null) {
        const game = await this.getActiveGame(pin);
        if (game && game.players) {
            return Object.values(game.players).sort((a, b) => b.score - a.score);
        }
        return [];
    },

    // Sync version for compatibility
    getLeaderboardSync() {
        const game = JSON.parse(localStorage.getItem(this.KEYS.ACTIVE_GAME) || 'null');
        if (game && game.players) {
            // Check if array or object
            const players = Array.isArray(game.players) ? game.players : Object.values(game.players);
            return players.sort((a, b) => b.score - a.score);
        }
        return [];
    },

    // Check if Firebase is enabled
    isGlobalMode() {
        return typeof isFirebaseEnabled === 'function' && isFirebaseEnabled();
    },

    // Global Leaderboard (Firestore Bridge)
    async saveGlobalScore(name, score, avatar) {
        if (typeof FirebaseDB !== 'undefined') {
            return await FirebaseDB.saveToGlobalLeaderboard(name, score, avatar);
        }
        return false;
    },

    async getGlobalLeaderboard(limit = 10) {
        if (typeof FirebaseDB !== 'undefined') {
            return await FirebaseDB.getGlobalLeaderboard(limit);
        }
        return [];
    },

    async saveGameResult(pin, gameSummary) {
        if (typeof FirebaseDB !== 'undefined') {
            return await FirebaseDB.saveGameResult(pin, gameSummary);
        }
        return false;
    },

    async getGlobalStats() {
        if (typeof FirebaseDB !== 'undefined') {
            return await FirebaseDB.getGlobalStats();
        }
        return null;
    }
};

// Initialize storage on load
Storage.init();
