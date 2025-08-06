const express = require('express');
const router = express.Router();
const { isAuthenticated, isAdmin } = require('../middleware/auth');
const pool = require('../config/db');

router.get('/form', isAuthenticated, isAdmin, (req, res) => {
    res.render('form');
});

router.post('/', isAuthenticated, isAdmin, async (req, res) => {
    const { naziv, opis, rok_prijave, pozicija, kompanija, potrebna_polja } = req.body;

    const potrebnaPoljaJson = JSON.stringify(potrebna_polja);

    try {
        const result = await pool.query(
            'INSERT INTO Konkurs (naziv, opis, rok_prijave, pozicija, kompanija, potrebna_polja) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
            [naziv, opis, rok_prijave, pozicija, kompanija, potrebnaPoljaJson]
        );
        res.redirect('/dashboard');


    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
});


module.exports = router;
