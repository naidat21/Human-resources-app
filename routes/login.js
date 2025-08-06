const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const bcrypt = require('bcrypt');
const candidatesRouter = require('./kandidat');

function isAuthenticated(req, res, next) {
    //console.log('Sesija:', req.session);
    if (req.session && req.session.user) {
      //  console.log('Korisnik prijavljen:', req.session.user); a
        return next();
    }
    //console.log('Korisnik nije prijavljen.');
    res.redirect('/login');
}


router.get('/', (req, res) => {
    res.render('login');  // Renderuj EJS fajl za login
});

router.post('/', async (req, res) => {
    const { username, password } = req.body;

    try {
        const result = await pool.query(
            'SELECT * FROM Users WHERE username = $1',
            [username]
        );

        if (result.rows.length > 0) {
            const user = result.rows[0];
            req.session.user = user; // Sačuvaj korisnika u sesiji

            console.log('Sesija nakon logina:', req.session);
            const match = await bcrypt.compare(password, user.password);

            if (match) {
                req.session.user = user; // Sačuvaj korisnika u sesiji

                if (user.role === 'admin') {
                    return res.redirect('/dashboard');
                } else if (user.role === 'user') {
                    return res.redirect('/kandidat/profile');
                }
            } else {
                res.status(401).send('Pogrešno korisničko ime ili lozinka');
            }
        } else {
            res.status(401).send('Pogrešno korisničko ime ili lozinka');
        }
    } catch (err) {
        console.error(err);
        res.status(500).send('Greška na serveru');
    }
});


router.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).send('Greška pri logout-u');
        }
        res.redirect('/login');
    });
});


router.use('/kandidat', isAuthenticated, candidatesRouter);  // Ove rute su sada zaštićene

module.exports = router;
