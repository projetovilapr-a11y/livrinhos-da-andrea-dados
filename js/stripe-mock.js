(function () {
'use strict';

const StripeMock = {
    async createCheckoutSession(book) {
        console.log('Stripe Mock: Creating session for', book.title);
        return {
            sessionId: 'sess_' + Math.random().toString(36).substr(2, 9),
            url: window.location.href // In mock, we just stay on page or go to a success page
        };
    },
    async confirmPayment(paymentData) {
        console.log('Stripe Mock: Confirming payment', paymentData);
        return new Promise((resolve) => {
            setTimeout(() => resolve({ status: 'succeeded', transactionId: 'txn_' + Date.now() }), 1500);
        });
    }
};

/* ---- exposicao global (scripts classicos) ---- */
window.LDA = window.LDA || {};
window.LDA.StripeMock = StripeMock;


})();
