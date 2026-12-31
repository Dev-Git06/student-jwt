
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error(
    'JWT_SECRET must be configured and at least 32 characters long.'
  );
}

// Middleware
app.use(helmet({
  contentSecurityPolicy: false
}));

app.use(cors());
app.use(express.json({ limit: '10kb' }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Too many login attempts. Please try again later.'
  }
});

// In-memory student storage
let students = [];
let nextStudentId = 1;

// Demo user
let users = [];

async function initializeDemoUser() {
  const passwordHash = await bcrypt.hash('admin123', 12);

  users = [{
    id: 1,
    username: 'admin',
    password: passwordHash
  }];

  console.log('Demo user initialized.');
}

// Normalize strings for duplicate detection
function normalizeValue(value) {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

// Authentication middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      message: 'Access token is required.'
    });
  }

  jwt.verify(token, JWT_SECRET, (error, user) => {
    if (error) {
      return res.status(403).json({
        message: 'Invalid or expired token.'
      });
    }

    req.user = user;
    next();
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    message: 'StudentDesk API is running.'
  });
});

// Login
app.post('/api/login', loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;

    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: 'Username and password are required.'
      });
    }

    const user = users.find(
      (item) => item.username === username.trim()
    );

    if (!user) {
      return res.status(401).json({
        message: 'Invalid username or password.'
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: 'Invalid username or password.'
      });
    }

    const token = jwt.sign(
      {
        id: user.id,
        username: user.username
      },
      JWT_SECRET,
      {
        expiresIn: JWT_EXPIRES_IN
      }
    );

    res.json({
      message: 'Login successful.',
      token,
      username: user.username
    });
  } catch (error) {
    console.error('Login error:', error);

    res.status(500).json({
      message: 'Internal server error during login.'
    });
  }
});

// Get all students
app.get('/api/students', authenticateToken, (_req, res) => {
  res.json({
    students
  });
});

// Add student
app.post('/api/students', authenticateToken, (req, res) => {
  const { name, course } = req.body;

  if (
    typeof name !== 'string' ||
    typeof course !== 'string' ||
    !name.trim() ||
    !course.trim()
  ) {
    return res.status(400).json({
      message: 'Student name and course are required.'
    });
  }

  if (
    name.trim().length > 80 ||
    course.trim().length > 80
  ) {
    return res.status(400).json({
      message: 'Name and course must not exceed 80 characters.'
    });
  }

  const cleanName = name.trim().replace(/\s+/g, ' ');
  const cleanCourse = course.trim().replace(/\s+/g, ' ');

  const duplicateStudent = students.find((student) => (
    normalizeValue(student.name) === normalizeValue(cleanName) &&
    normalizeValue(student.course) === normalizeValue(cleanCourse)
  ));

  if (duplicateStudent) {
    return res.status(409).json({
      message: 'Duplicate student record detected.',
      duplicate: true,
      duplicateStudent: {
        id: duplicateStudent.id,
        name: duplicateStudent.name,
        course: duplicateStudent.course
      }
    });
  }

  const newStudent = {
    id: nextStudentId++,
    name: cleanName,
    course: cleanCourse
  };

  students.push(newStudent);

  res.status(201).json({
    message: 'Student added successfully.',
    student: newStudent
  });
});

// Update student
app.put('/api/students/:id', authenticateToken, (req, res) => {
  const studentId = Number(req.params.id);
  const { name, course } = req.body;

  if (!Number.isInteger(studentId) || studentId <= 0) {
    return res.status(400).json({
      message: 'Invalid student ID.'
    });
  }

  if (
    typeof name !== 'string' ||
    typeof course !== 'string' ||
    !name.trim() ||
    !course.trim()
  ) {
    return res.status(400).json({
      message: 'Student name and course are required.'
    });
  }

  if (
    name.trim().length > 80 ||
    course.trim().length > 80
  ) {
    return res.status(400).json({
      message: 'Name and course must not exceed 80 characters.'
    });
  }

  const studentIndex = students.findIndex(
    (student) => student.id === studentId
  );

  if (studentIndex === -1) {
    return res.status(404).json({
      message: 'Student record not found.'
    });
  }

  const cleanName = name.trim().replace(/\s+/g, ' ');
  const cleanCourse = course.trim().replace(/\s+/g, ' ');

  // Exclude the current student from duplicate detection
  const duplicateStudent = students.find((student) => (
    student.id !== studentId &&
    normalizeValue(student.name) === normalizeValue(cleanName) &&
    normalizeValue(student.course) === normalizeValue(cleanCourse)
  ));

  if (duplicateStudent) {
    return res.status(409).json({
      message: 'Another student with these details already exists.',
      duplicate: true,
      duplicateStudent: {
        id: duplicateStudent.id,
        name: duplicateStudent.name,
        course: duplicateStudent.course
      }
    });
  }

  students[studentIndex] = {
    ...students[studentIndex],
    name: cleanName,
    course: cleanCourse
  };

  res.json({
    message: 'Student updated successfully.',
    student: students[studentIndex]
  });
});

// Delete student
app.delete('/api/students/:id', authenticateToken, (req, res) => {
  const studentId = Number(req.params.id);

  if (!Number.isInteger(studentId) || studentId <= 0) {
    return res.status(400).json({
      message: 'Invalid student ID.'
    });
  }

  const studentIndex = students.findIndex(
    (student) => student.id === studentId
  );

  if (studentIndex === -1) {
    return res.status(404).json({
      message: 'Student record not found.'
    });
  }

  const deletedStudent = students.splice(studentIndex, 1)[0];

  res.json({
    message: 'Student deleted successfully.',
    student: deletedStudent
  });
});

// API fallback
app.use('/api', (_req, res) => {
  res.status(404).json({
    message: 'API route not found.'
  });
});

// Serve React frontend
const frontendPath = path.join(__dirname, '../../frontend/dist');

app.use(express.static(frontendPath));

app.get('*', (_req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// Start server
initializeDemoUser()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`StudentDesk server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize server:', error);
    process.exit(1);
  });
