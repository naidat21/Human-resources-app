const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const path = require('path');
const upload = require('../config/multerConfig');
const bcrypt = require('bcrypt');


router.get('/kreiraj', (req, res) => {
    res.render('kreirajKandidata');
});

router.post('/kreiraj', upload.single('cv'), async (req, res) => {
    const { username, email, password, role, experience, education, skills } = req.body;
    const cvPath = req.file ? req.file.path : null;

    try {
        const hashedPassword = await bcrypt.hash(password, 10); // 10 je broj rundi šifrovanja

        const userResult = await pool.query(
            'INSERT INTO Users (username, email, password, role) VALUES ($1, $2, $3, $4) RETURNING id',
            [username, email, hashedPassword, 'user']
        );

        const userId = userResult.rows[0].id;

        await pool.query(
            'INSERT INTO Candidates (user_id, experience, education, skills, cv) VALUES ($1, $2, $3, $4, $5)',
            [userId, experience, education, skills, cvPath]
        );
        res.redirect('/login')
       // res.status(201).send('Profil kandidata je uspešno kreiran!');
    } catch (err) {
        console.error(err);
        res.status(500).send('Greška prilikom kreiranja profila');
    }
});



router.get('/edit', async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM Candidates WHERE user_id = $1',
            [req.session.user.id]
        );
        const candidate = result.rows[0];
        res.render('editKandidata', { candidate });
    } catch (err) {
        console.error(err);
        res.status(500).send('Greška pri učitavanju profila');
    }
});

router.post('/edit', async (req, res) => {
    const { experience, education, skills, cv } = req.body;

    try {
        await pool.query(
            'UPDATE Candidates SET experience = $1, education = $2, skills = $3, cv = $4 WHERE user_id = $5',
            [experience, education, skills, cv, req.session.user.id]
        );
        res.redirect('/kandidat/profile');
    } catch (err) {
        console.error(err);
        res.status(500).send('Greška pri čuvanju izmena');
    }
});

router.get('/profile', async (req, res) => {
    try {
        const result = await pool.query(
            `
            SELECT 
                u.username, 
                u.email, 
                c.experience, 
                c.education, 
                c.skills, 
                c.cv
            FROM 
                Users u
            INNER JOIN 
                Candidates c 
            ON 
                u.id = c.user_id
            WHERE 
                u.id = $1
            `,
            [req.session.user.id]
        );

        // Ako ne postoji kandidat, vrati poruku o grešci
        if (result.rows.length === 0) {
            return res.status(404).send('Profil kandidata nije pronađen');
        }

        const candidate = result.rows[0];
        res.render('profilKandidata', { candidate }); // Prosleđivanje podataka šablonu
    } catch (err) {
        console.error(err);
        res.status(500).send('Greška pri učitavanju profila');
    }
});

router.get('/konkursi', async (req, res) => {
    const { kompanija, pozicija, rok_prijave } = req.query; // Dobijanje filtera iz query string-a

    try {
        // SQL upit sa dinamičkim filtriranjem
        let query = `
            SELECT * 
            FROM Konkurs
            WHERE aktivan = TRUE
        `;
        const params = [];

        if (kompanija) {
            params.push(kompanija);
            query += ` AND kompanija = $${params.length}`;
        }

        if (pozicija) {
            params.push(pozicija);
            query += ` AND pozicija = $${params.length}`;
        }

        if (rok_prijave) {
            params.push(rok_prijave);
            query += ` AND rok_prijave >= $${params.length}`;
        }

        const result = await pool.query(query, params);
        const konkursi = result.rows;

        res.render('pregledKonkursa', { konkursi }); // Prikaz stranice sa konkursima
    } catch (err) {
        console.error(err);
        res.status(500).send('Greška pri učitavanju konkursa');
    }
});

router.post('/apply/:id', async (req, res) => {
    try {
        const userId = req.session.user.id; // ID korisnika iz sesije
        const konkursId = req.params.id; // ID konkursa

        const konkursResult = await pool.query('SELECT * FROM Konkurs WHERE id = $1', [konkursId]);

        if (!konkursResult.rows.length) {
            return res.status(404).send('Konkurs nije pronađen');
        }

        // Potrebna polja (ako je JSONB tip)
        let potrebnaPolja = konkursResult.rows[0].potrebna_polja;

        // Ako nije JSONB, pretvori ga
        if (typeof potrebnaPolja === 'string') {
            potrebnaPolja = JSON.parse(potrebnaPolja); // Ako je u stringu, parsiraj ga
        }

        // Kreiraj objekat za dokumente
        const dokumenti = {};
        potrebnaPolja.forEach((polje) => {
            if (req.files && req.files[`dokumenti[${polje}]`]) {
                dokumenti[polje] = req.files[`dokumenti[${polje}]`][0].path;
            }
        });

        const query = `
            INSERT INTO Prijava (user_id, konkurs_id, dokumenti)
            VALUES ($1, $2, $3)
        `;
        await pool.query(query, [userId, konkursId, JSON.stringify(dokumenti)]);
        res.redirect('/kandidat/profile');
       // res.send('Prijava j');
    } catch (err) {
        console.error('Greška pri unosu prijave:', err);
        res.status(500).send('Došlo je do greške na serveru');
    }
});


router.get('/apply/:id', async (req, res) => {
    try {
        const konkurs = await pool.query('SELECT * FROM Konkurs WHERE id = $1', [req.params.id]);

        if (!konkurs.rows.length) {
            return res.status(404).send('Konkurs nije pronađen');
        }

        let potrebnaPolja = konkurs.rows[0].potrebna_polja;

        if (Array.isArray(potrebnaPolja)) {
            console.log(potrebnaPolja); // ["cv", "certifikati", "portfolio"]
        } else {
            potrebnaPolja = potrebnaPolja.split(',');
        }

        res.render('prijavaKonkurs', { konkurs: konkurs.rows[0], potrebnaPolja });
    } catch (err) {
        console.error('Greška prilikom dobavljanja konkursa:', err);
        res.status(500).send('Došlo je do greške na serveru');
    }
});

router.get('/status-prijava', async (req, res) => {
    try {
        const userId = req.session.user.id; // ID korisnika iz sesije
        console.log('ID korisnika:', userId); // Proveri ID korisnika

        const query = `
                        SELECT 
                k.naziv AS naziv_konkursa,
                k.kompanija,
                k.pozicija,
                sp.status,
                sp.datum,
                COALESCE(i.komentar, 'Nema komentara') AS komentar
            FROM 
                statusprijave sp
            INNER JOIN 
                Konkurs k ON sp.konkurs_id = k.id
            LEFT JOIN 
                Intervju i ON i.user_id = sp.user_id AND i.konkurs_id = sp.konkurs_id
            WHERE 
                sp.user_id = $1
            ORDER BY 
                sp.datum DESC
        `;

        const result = await pool.query(query, [userId]);
        console.log('Rezultat iz baze:', result.rows); // Proveri podatke iz baze

        const prijave = result.rows;
        console.log('Podaci za prijave:', prijave);

        res.render('statusPrijave', { prijave });
    } catch (err) {
        console.error('Greška pri dobavljanju statusa prijava:', err);
        res.status(500).send('Došlo je do greške na serveru');
    }
});



module.exports = router;
