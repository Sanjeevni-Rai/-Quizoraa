/**
 * QUIZORAA - Firebase Configuration
 * Real-time database for global multiplayer
 */

// Firebase CDN imports are in index.html
// This file initializes Firebase with project config

const firebaseConfig = {
    // User-provided configuration
    apiKey: "AIzaSyBPMiZ13c7LSqb2sSv4AMoynN5aPVNK5B4",
    authDomain: "quizoraa-9cf52.firebaseapp.com",
    databaseURL: "https://quizoraa-9cf52-default-rtdb.firebaseio.com/",
    projectId: "quizoraa-9cf52",
    storageBucket: "quizoraa-9cf52.firebasestorage.app",
    messagingSenderId: "121116755635",
    appId: "1:121116755635:web:c89cd99937c1fcba9bd2c6"
};

// Firebase will be initialized after SDK loads
let firebaseReady = false;
let firebaseReadyResolve;
const firebaseReadyPromise = new Promise(resolve => {
    firebaseReadyResolve = resolve;
});

/**
 * Helper to wait for Firebase and Auth to be ready
 */
async function waitForFirebase() {
    if (firebaseReady) return true;
    const timeout = new Promise(resolve => setTimeout(() => resolve(false), 10000));
    return await Promise.race([firebaseReadyPromise, timeout]);
}

// Initialize Firebase when SDK is loaded
function initFirebase() {
    try {
        if (typeof firebase !== 'undefined') {
            // Check if already initialized to prevent errors (fix for Live Server)
            if (firebase.apps.length === 0) {
                firebase.initializeApp(firebaseConfig);
            }

            database = firebase.database();

            // Initialize Firestore
            try {
                firestore = firebase.firestore();
                // Enable persistence for offline support (if possible)
                firestore.enablePersistence().catch(err => {
                    if (err.code == 'failed-precondition') {
                        console.warn('Firestore persistence failed: multiple tabs open');
                    } else if (err.code == 'unimplemented') {
                        console.warn('Firestore persistence not supported by browser');
                    }
                });
                console.log('✅ Firestore initialized');
            } catch (fsError) {
                console.warn('Firestore not available:', fsError);
            }

            // Enable Anonymous Auth (Fixes permission issues)
            if (firebase.auth) {
                const authTimeout = setTimeout(() => {
                    console.warn('⚠️ Firebase Auth: Connection slow/timeout. Check if Anonymous Auth is enabled in Firebase Console.');
                }, 5000);

                firebase.auth().signInAnonymously()
                    .then(() => {
                        clearTimeout(authTimeout);
                        firebaseReady = true;
                        firebaseReadyResolve(true);
                        console.log('✅ Firebase Auth: Signed in anonymously');
                        document.dispatchEvent(new CustomEvent('firebase-ready'));
                    })
                    .catch((error) => {
                        clearTimeout(authTimeout);
                        firebaseReady = true;
                        firebaseReadyResolve(true);
                        console.error('❌ Firebase Auth: Failed. Ensure Anonymous Auth is enabled.', error);
                    });
            } else {
                firebaseReady = true;
                firebaseReadyResolve(true);
            }

            console.log('✅ Firebase connected - Global multiplayer enabled!');
            return true;
        }
    } catch (error) {
        console.warn('Firebase init error, using local fallback:', error);
    }
    return false;
}

// Firebase Database Operations
const FirebaseDB = {
    // Save a quiz to Firebase (RTDB for live, Firestore for permanent)
    async saveQuiz(quiz) {
        await waitForFirebase();
        if (!firebaseReady) return false;
        try {
            // 1. RTDB (For real-time discovery)
            await database.ref(`quizzes/${quiz.pin}`).set({
                ...quiz,
                createdAt: Date.now(),
                status: 'waiting'
            });

            // 2. Firestore (For permanent archive)
            if (firestore) {
                await firestore.collection('quizzes').doc(quiz.pin).set({
                    ...quiz,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });

                // Increment global quiz count
                const statsRef = firestore.collection('stats').doc('globals');
                statsRef.set({
                    totalQuizzes: firebase.firestore.FieldValue.increment(1),
                    totalQuestions: firebase.firestore.FieldValue.increment(quiz.questions.length)
                }, { merge: true });
            }
            return true;
        } catch (error) {
            console.error('Error saving quiz:', error);
            return false;
        }
    },

    // Get quiz by PIN
    async getQuizByPIN(pin) {
        await waitForFirebase();
        if (!firebaseReady) return null;
        try {
            // Try RTDB first
            const snapshot = await database.ref(`quizzes/${pin}`).once('value');
            const data = snapshot.val();
            if (data) return data;

            // Try Firestore as fallback
            if (firestore) {
                const doc = await firestore.collection('quizzes').doc(pin).get();
                if (doc.exists) return doc.data();
            }
            return null;
        } catch (error) {
            console.error('Error getting quiz:', error);
            return null;
        }
    },

    // Save active game state
    async saveActiveGame(gameState) {
        await waitForFirebase();
        if (!firebaseReady) return false;
        try {
            await database.ref(`games/${gameState.pin}`).set(gameState);
            return true;
        } catch (error) {
            console.error('Error saving game:', error);
            return false;
        }
    },

    // Get active game
    async getActiveGame(pin) {
        await waitForFirebase();
        if (!firebaseReady) return null;
        try {
            const snapshot = await database.ref(`games/${pin}`).once('value');
            return snapshot.val();
        } catch (error) {
            console.error('Error getting game:', error);
            return null;
        }
    },

    // Lightweight check if game exists and is waiting (OPTIMIZATION)
    async checkGameStatus(pin) {
        await waitForFirebase();
        if (!firebaseReady) return null;
        try {
            const snapshot = await database.ref(`games/${pin}/status`).once('value');
            return snapshot.val();
        } catch (error) {
            console.error('Error checking status:', error);
            return null;
        }
    },

    // Add player to game (Optimized)
    async addPlayer(pin, player) {
        await waitForFirebase();
        if (!firebaseReady) return false;
        try {
            await database.ref(`games/${pin}/players/${player.id}`).set(player);

            // Increment global player count stat
            if (firestore) {
                const statsRef = firestore.collection('stats').doc('globals');
                statsRef.set({
                    totalPlayers: firebase.firestore.FieldValue.increment(1)
                }, { merge: true });
            }
            return true;
        } catch (error) {
            console.error('Error adding player:', error);
            return false;
        }
    },

    // Listen for game updates (real-time)
    onGameUpdate(pin, callback) {
        if (!firebaseReady) return null;
        const gameRef = database.ref(`games/${pin}`);
        gameRef.on('value', (snapshot) => {
            callback(snapshot.val());
        });
        return gameRef;
    },

    // Stop listening
    offGameUpdate(ref) {
        if (ref) ref.off();
    },

    // Submit answer
    async submitAnswer(pin, playerId, questionIndex, answerIndex, timeRemaining) {
        if (!firebaseReady) return false;
        try {
            await database.ref(`games/${pin}/answers/${questionIndex}/${playerId}`).set({
                answer: answerIndex,
                timeRemaining: timeRemaining,
                timestamp: Date.now()
            });
            return true;
        } catch (error) {
            console.error('Error submitting answer:', error);
            return false;
        }
    },

    // Atomic Score Update (Prevents Race Conditions)
    async updatePlayerScore(pin, playerId, scoreToAdd, answerRecord) {
        if (!firebaseReady) return false;
        try {
            const playerRef = database.ref(`games/${pin}/players/${playerId}`);

            // Transaction allows atomic read-modify-write
            await playerRef.transaction((player) => {
                if (player) {
                    player.score = (player.score || 0) + scoreToAdd;
                    if (!player.answers) player.answers = [];
                    player.answers.push(answerRecord);
                }
                return player;
            });
            return true;
        } catch (error) {
            console.error('Error updating score:', error);
            return false;
        }
    },

    // Update game status
    async updateGameStatus(pin, status, additionalData = {}) {
        if (!firebaseReady) return false;
        try {
            await database.ref(`games/${pin}`).update({
                status,
                ...additionalData
            });
            return true;
        } catch (error) {
            console.error('Error updating status:', error);
            return false;
        }
    },

    // Delete game
    async deleteGame(pin) {
        if (!firebaseReady) return false;
        try {
            await database.ref(`games/${pin}`).remove();
            await database.ref(`quizzes/${pin}`).remove();
            return true;
        } catch (error) {
            console.error('Error deleting game:', error);
            return false;
        }
    },

    // GLOBAL LEADERBOARD (Firestore)
    async saveToGlobalLeaderboard(name, score, avatar) {
        if (!firestore) return false;
        try {
            // Use name + avatar as a pseudo-unique ID or just let Firestore generate one
            await firestore.collection('leaderboard').add({
                name,
                score,
                avatar,
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
            console.log('✅ Score saved to global leaderboard');
            return true;
        } catch (error) {
            console.error('Error saving to global leaderboard:', error);
            return false;
        }
    },

    async getGlobalLeaderboard(limit = 10) {
        await waitForFirebase();
        if (!firestore) return [];
        try {
            const snapshot = await firestore.collection('leaderboard')
                .orderBy('score', 'desc')
                .limit(limit)
                .get();

            return snapshot.docs.map(doc => doc.data());
        } catch (error) {
            console.error('Error getting global leaderboard:', error);
            return [];
        }
    },

    // Save full game results (for history)
    async saveGameResult(pin, gameSummary) {
        await waitForFirebase();
        if (!firestore) return false;
        try {
            await firestore.collection('game_results').doc(pin).set({
                ...gameSummary,
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
            console.log(`✅ Game result for PIN ${pin} saved to Firestore`);
            return true;
        } catch (error) {
            console.error('Error saving game result:', error);
            return false;
        }
    },

    // Get Global Stats
    async getGlobalStats() {
        await waitForFirebase();
        if (!firestore) return null;
        try {
            const doc = await firestore.collection('stats').doc('globals').get();
            return doc.exists ? doc.data() : null;
        } catch (error) {
            console.error('Error getting global stats:', error);
            return null;
        }
    }
};

// Check if Firebase is available
function isFirebaseEnabled() {
    return firebaseReady;
}
