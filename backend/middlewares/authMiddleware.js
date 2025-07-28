const jwt = require('jsonwebtoken');
const User = require('../Models/userModel.js');
async function authenticate(req, res, next) {
  let token = req.cookies.jwt;

  if (!token) {
    return res.status(401).json({ error: "Not authorized, no token." });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.userId).select("-password");
    if (!req.user) {
      return res.status(401).json({ error: "User not found." });
    }
    next();
  } catch (error) {
    return res.status(401).json({ error: "Not authorized, token failed." });
  }
}


async function authorizeAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(401).send("Not authorized as an admin.");
  }
}


module.exports = {
  authenticate,
  authorizeAdmin,
};
