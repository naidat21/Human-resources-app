const bcrypt = require('bcrypt');
const pool = require('./config/db'); // Prilagodi putanju do tvoje baze

(async () => {
    try {
        const result = await pool.query('SELECT id, password FROM Users');
        const users = result.rows;

        for (let user of users) {
            const hashedPassword = await bcrypt.hash(user.password, 10);

            await pool.query(
                'UPDATE Users SET password = $1 WHERE id = $2',
                [hashedPassword, user.id]
            );

            console.log(`Lozinka za korisnika ID ${user.id} je ažurirana.`);
        }

        console.log('Sve lozinke su uspešno šifrovane.');
        process.exit();
    } catch (err) {
        console.error('Greška prilikom šifrovanja lozinki:', err);
        process.exit(1);
    }
})();
