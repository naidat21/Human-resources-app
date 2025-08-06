const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: 'tahirovicnaida4@gmail.com',
        pass: 'pwpz cdem zakl qvuf',
    },
});

async function posaljiEmail(primalac, predmet, poruka) {
    try {
        await transporter.sendMail({
            from: 'tahirovicnaida4@gmail.com',
            to: primalac,
            subject: predmet,
            text: poruka
        });
        console.log('Email uspešno poslat korisniku:', primalac);
    } catch (error) {
        console.error('Greška prilikom slanja emaila:', error.message, error.stack);
    }
}

module.exports = posaljiEmail;
