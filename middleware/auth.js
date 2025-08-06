function isAuthenticated(req, res, next) {
    if (req.session.user) {
        return next();  // Ako je korisnik ulogovan, nastavi dalje
    }
    res.redirect('/login');  // Ako nije, prebaci ga na login
}

function isAdmin(req, res, next) {
    if (req.session.user && req.session.user.role === 'admin') {
        return next();  // Ako je korisnik admin, nastavi dalje
    }
    res.status(403).send('Nemate pristup ovoj stranici');
}

module.exports = { isAuthenticated, isAdmin };
