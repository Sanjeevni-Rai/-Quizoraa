/**
 * QUIZORAA - Quiz Engine Module
 * Handles quiz logic, scoring, and timer
 */

const Quiz = {
    currentTimer: null,
    timeRemaining: 0,
    totalTime: 0,
    onTimerTick: null,
    onTimerEnd: null,

    // Calculate score based on correctness and time
    calculateScore(isCorrect, timeRemaining, totalTime) {
        if (!isCorrect) return 0;

        const basePoints = 1000;
        const speedBonus = Math.round((timeRemaining / totalTime) * 500);
        return basePoints + speedBonus;
    },

    // Start timer for a question
    startTimer(seconds, onTick, onEnd) {
        this.stopTimer();
        this.timeRemaining = seconds;
        this.totalTime = seconds;
        this.onTimerTick = onTick;
        this.onTimerEnd = onEnd;

        if (onTick) onTick(this.timeRemaining);

        this.currentTimer = setInterval(() => {
            this.timeRemaining--;

            if (this.onTimerTick) {
                this.onTimerTick(this.timeRemaining);
            }

            if (this.timeRemaining <= 0) {
                this.stopTimer();
                if (this.onTimerEnd) {
                    this.onTimerEnd();
                }
            }
        }, 1000);
    },

    // Stop the timer
    stopTimer() {
        if (this.currentTimer) {
            clearInterval(this.currentTimer);
            this.currentTimer = null;
        }
    },

    // Get current time remaining
    getTimeRemaining() {
        return this.timeRemaining;
    },

    // Get total time for current question
    getTotalTime() {
        return this.totalTime;
    },

    // Validate quiz data
    validateQuiz(quiz) {
        if (!quiz.title || quiz.title.trim() === '') {
            return { valid: false, error: 'Quiz title is required' };
        }

        if (!quiz.questions || quiz.questions.length === 0) {
            return { valid: false, error: 'At least one question is required' };
        }

        for (let i = 0; i < quiz.questions.length; i++) {
            const q = quiz.questions[i];
            if (!q.text || q.text.trim() === '') {
                return { valid: false, error: `Question ${i + 1} text is required` };
            }

            const filledAnswers = q.answers.filter(a => a && a.trim() !== '');
            if (filledAnswers.length < 2) {
                return { valid: false, error: `Question ${i + 1} needs at least 2 answers` };
            }

            if (q.correctAnswer === undefined || q.correctAnswer === null) {
                return { valid: false, error: `Question ${i + 1} needs a correct answer selected` };
            }
        }

        return { valid: true };
    },

    // Create a new game state from quiz
    createGameState(quiz) {
        return {
            pin: quiz.pin,
            quizTitle: quiz.title,
            questions: quiz.questions,
            players: [],
            currentQuestionIndex: -1,
            status: 'waiting', // waiting, playing, question, result, finished
            startTime: null,
            endTime: null
        };
    },

    // Check if answer is correct
    isCorrectAnswer(questionIndex, answerIndex) {
        const game = Storage.getActiveGame();
        if (game && game.questions[questionIndex]) {
            return game.questions[questionIndex].correctAnswer === answerIndex;
        }
        return false;
    },

    // Get current question
    getCurrentQuestion() {
        const game = Storage.getActiveGame();
        if (game && game.currentQuestionIndex >= 0) {
            return game.questions[game.currentQuestionIndex];
        }
        return null;
    },

    // Move to next question
    nextQuestion() {
        const game = Storage.getActiveGame();
        if (game) {
            game.currentQuestionIndex++;
            if (game.currentQuestionIndex >= game.questions.length) {
                game.status = 'finished';
                game.endTime = Date.now();
            } else {
                game.status = 'question';
            }
            Storage.saveActiveGame(game);
            return game;
        }
        return null;
    },

    // Get answered count for current question
    getAnsweredCount() {
        const game = Storage.getActiveGame();
        if (game) {
            return game.players.filter(p =>
                p.answers.some(a => a.questionIndex === game.currentQuestionIndex)
            ).length;
        }
        return 0;
    },

    // Check if all players answered
    allPlayersAnswered() {
        const game = Storage.getActiveGame();
        if (game) {
            return this.getAnsweredCount() >= game.players.length;
        }
        return false;
    }
};
