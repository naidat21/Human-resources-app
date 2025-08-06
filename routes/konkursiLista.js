const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const posaljiEmail = require('../config/emailService');


router.get('/konkursiLista', async (req, res) => {
    const { filter, search } = req.query;

    let query = 'SELECT * FROM Konkurs WHERE 1=1';
    const params = [];

    if (filter === 'aktivan') {
        query += ' AND aktivan = true';
    } else if (filter === 'arhiviran') {
        query += ' AND aktivan = false';
    }

    if (search) {
        query += params.length
            ? ` AND (naziv ILIKE $${params.length + 1} OR opis ILIKE $${params.length + 1} OR kompanija ILIKE $${params.length + 1})`
            : ` AND (naziv ILIKE $1 OR opis ILIKE $1 OR kompanija ILIKE $1)`;
        params.push(`%${search}%`);
    }

    try {
        const result = await pool.query(query, params);
        res.render('konkursiLista', { konkursi: result.rows, filter, search });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


router.post('/konkurs/arhiviraj/:id', async (req, res) => {
    const { id } = req.params;

    try {
        const query = 'UPDATE Konkurs SET aktivan = $1 WHERE id = $2';
        await pool.query(query, [false, id]);
        res.redirect('/konkursiLista');
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ error: 'Došlo je do greške pri arhiviranju konkursa.' });
    }
});

router.get('/konkurs/:id/prijave', async (req, res) => {
    const { id } = req.params;

    try {
        const query = `
            SELECT 
                u.id AS user_id, u.username, u.email, 
                c.experience, c.education, c.skills, c.cv
            FROM Prijava p
            INNER JOIN Users u ON p.user_id = u.id
            LEFT JOIN Candidates c ON u.id = c.user_id
            WHERE p.konkurs_id = $1
        `;

        const result = await pool.query(query, [id]);

        res.render('prijaveLista', { prijave: result.rows, konkursId: id });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ error: 'Došlo je do greške pri dohvaćanju prijava.' });
    }
});


router.post('/konkurs/:konkurs_id/oceni/:user_id', async (req, res) => {
    const { konkurs_id, user_id } = req.params;
    const { experience, education, skills, comment } = req.body;

    if (isNaN(konkurs_id) || isNaN(user_id)) {
        return res.status(400).send('ID konkursa ili korisnika nije validan');
    }

    try {
        const ocena = (parseInt(experience) + parseInt(education) + parseInt(skills)) / 3;

        await pool.query(`
            INSERT INTO OceneKandidata (user_id, konkurs_id, ocena, komentar)
            VALUES ($1, $2, $3, $4)
        `, [user_id, konkurs_id, ocena, comment]);

        res.redirect(`/konkurs/${konkurs_id}/prijave`); // Vrati na listu prijavljenih kandidata za konkurs
    } catch (error) {
        console.error('Greška prilikom ocenjivanja kandidata:', error);
        res.status(500).send('Greška na serveru.');
    }
});

router.post('/konkurs/:konkursId/status/:userId', async (req, res) => {
    const { konkursId, userId } = req.params;
    const { status, intervjuDatum } = req.body;

    try {
        const updateStatusQuery = `
            INSERT INTO StatusPrijave (user_id, konkurs_id, status)
            VALUES ($1, $2, $3)
            ON CONFLICT (user_id, konkurs_id)
            DO UPDATE SET
                status = EXCLUDED.status,
                datum = CURRENT_TIMESTAMP;
        `;

        await pool.query(updateStatusQuery, [userId, konkursId, status]);

        if (status === 'Pozvan na intervju') {
            if (!intervjuDatum) {
                return res.status(400).send('Datum intervjua nije unet.');
            }

            const zakaziIntervjuQuery = `
                INSERT INTO Intervju (konkurs_id, user_id, termin)
                VALUES ($1, $2, $3)
                ON CONFLICT (konkurs_id, user_id)
                DO UPDATE SET
                    termin = EXCLUDED.termin;
            `;
            await pool.query(zakaziIntervjuQuery, [konkursId, userId, intervjuDatum]);
        }

        const userQuery = `SELECT email FROM Users WHERE id = $1`;
        const result = await pool.query(userQuery, [userId]);
        const email = result.rows[0].email;

        const konkursQuery = `SELECT naziv FROM Konkurs WHERE id = $1`;
        const konkursResult = await pool.query(konkursQuery, [konkursId]);
        const imeKonkursa = konkursResult.rows[0].naziv;

        const predmet = 'Obaveštenje o statusu prijave';
        let poruka = `Poštovani,\n\nVaš status prijave za konkurs "${imeKonkursa}" je ažuriran na: "${status}".\n`;

        if (status === 'Pozvan na intervju') {
            poruka += `Termin za intervju je zakazan za: ${intervjuDatum}.\n\n`;
        }

        poruka += 'Hvala što ste učestvovali!\n\nSrdačan pozdrav.';
        await posaljiEmail(email, predmet, poruka);

        res.redirect(`/konkurs/${konkursId}/prijave`);
    } catch (error) {
        console.error('Greška prilikom ažuriranja statusa prijave:', error);
        res.status(500).send('Greška na serveru.');
    }
});


router.get('/konkurs/:konkurs_id/rangiranj', async (req, res) => {
    const { konkurs_id } = req.params;

    try {
        // Dohvati rangiranje kandidata za konkurs
        const rangiranjeQuery = await pool.query(`
            SELECT 
                u.id AS user_id,
                u.username,
                u.email,
                o.ocena,
                RANK() OVER (ORDER BY o.ocena DESC) AS rang
            FROM 
                OceneKandidata o
            INNER JOIN 
                Users u ON o.user_id = u.id
            WHERE 
                o.konkurs_id = $1
            ORDER BY 
                rang ASC;
        `, [konkurs_id]);

        const rangiraniKandidati = rangiranjeQuery.rows;
        res.render('rangiranje', { rangiraniKandidati, konkursId: konkurs_id });
    } catch (error) {
        console.error('Greška prilikom preuzimanja rangiranja:', error);
        res.status(500).send('Greška na serveru.');
    }
});

router.post('/konkurs/:id/rangiraj', async (req, res) => {
    const { id } = req.params; // Dohvata ID konkursa iz URL-a

    try {
        const rangiranjeQuery = await pool.query(`
            SELECT 
                u.id AS user_id,
                u.username,  
                u.email,  
                o.ocena,  
                RANK() OVER (ORDER BY o.ocena DESC) AS rang  
            FROM 
                users u
            JOIN 
                OceneKandidata o ON u.id = o.user_id  
            WHERE 
                o.konkurs_id = $1  
            ORDER BY 
                rang ASC;
        `, [id]);

        const rangiraniKandidati = rangiranjeQuery.rows;

        res.render('rangiranje', { rangiraniKandidati });
    } catch (error) {
        console.error('Greška prilikom rangiranja kandidata:', error);
        res.status(500).send('Došlo je do greške na serveru prilikom rangiranja.');
    }
});


router.get('/konkurs/:konkurs_id/oceni/:user_id', async (req, res) => {
    const { konkurs_id, user_id } = req.params;

    try {
        const kandidatQuery = await pool.query(`
            SELECT u.username, u.email, c.experience, c.education, c.skills
            FROM Users u
            LEFT JOIN Candidates c ON u.id = c.user_id
            WHERE u.id = $1
        `, [user_id]);

        if (kandidatQuery.rows.length === 0) {
            return res.status(404).send('Kandidat nije pronađen.');
        }

        const kandidat = kandidatQuery.rows[0];
        kandidat.user_id=user_id;
        res.render('oceni', { kandidat, konkursId: konkurs_id });
    } catch (error) {
        console.error('Greška prilikom dohvaćanja kandidata:', error);
        res.status(500).send('Greška na serveru.');
    }
});

router.get('/konkurs/:konkursId/intervju/:userId', async (req, res) => {
    const { konkursId, userId } = req.params;

    try {
        res.render('izborTermina', { konkursId, userId });
    } catch (error) {
        console.error('Greška prilikom prikaza stranice za izbor termina:', error);
        res.status(500).send('Došlo je do greške na serveru.');
    }
});

router.post('/konkurs/:konkursId/intervju/:userId', async (req, res) => {
    const { konkursId, userId } = req.params;
    const { termin } = req.body; // Dohvati izabrani termin iz forme

    try {
        await pool.query(`
            INSERT INTO Intervju (user_id, konkurs_id, termin)
            VALUES ($1, $2, $3)
        `, [userId, konkursId, termin]);

        res.redirect(`/konkurs/${konkursId}/prijave`);
    } catch (error) {
        console.error('Greška prilikom čuvanja termina:', error);
        res.status(500).send('Došlo je do greške na serveru.');
    }
});

router.post('/konkurs/:konkursId/user/:userId/komentar', async (req, res) => {
    const konkursId = req.params.konkursId;
    const userId = req.params.userId;
    const { komentar } = req.body;

    try {
        const query = `
            UPDATE Intervju
            SET komentar = $1
            WHERE konkurs_id = $2 AND user_id = $3
        `;

        const values = [komentar, konkursId, userId];

        const result = await pool.query(query, values);

        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Intervju nije pronađen.' });
        }
        res.redirect(`/konkurs/${konkursId}/prijave`);

        //res.status(200).json({ message: 'Komentar uspešno ažuriran.' });
    } catch (err) {
        console.error('Greška prilikom ažuriranja komentara:', err);
        res.status(500).json({ error: 'Došlo je do greške na serveru.' });
    }
});


module.exports = router;

