
import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';

const API =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api');

const api = axios.create({
  baseURL: API,
  timeout: 10000
});

function getErrorMessage(error, fallback) {
  return (
    error.response?.data?.message ||
    error.message ||
    fallback
  );
}

export default function App() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [token, setToken] = useState(
    () => localStorage.getItem('token') || ''
  );

  const [currentUser, setCurrentUser] = useState(
    () => localStorage.getItem('username') || ''
  );

  const [students, setStudents] = useState([]);
  const [name, setName] = useState('');
  const [course, setCourse] = useState('');

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('info');

  const [editingStudentId, setEditingStudentId] = useState(null);
  const [loginVisible, setLoginVisible] = useState(false);

  const [popup, setPopup] = useState({
    show: false,
    title: '',
    message: '',
    type: 'error',
    duplicateStudent: null
  });

  const authConfig = useMemo(
    () => ({
      headers: {
        Authorization: `Bearer ${token}`
      }
    }),
    [token]
  );

  const notify = (text, type = 'info') => {
    setMessage(text);
    setMessageType(type);
  };

  const showPopup = (
    title,
    popupMessage,
    type = 'error',
    duplicateStudent = null
  ) => {
    setPopup({
      show: true,
      title,
      message: popupMessage,
      type,
      duplicateStudent
    });
  };

  const closePopup = () => {
    setPopup({
      show: false,
      title: '',
      message: '',
      type: 'error',
      duplicateStudent: null
    });
  };

  useEffect(() => {
    if (!popup.show) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closePopup();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [popup.show]);

  const logout = useCallback((reason = '') => {
    localStorage.removeItem('token');
    localStorage.removeItem('username');

    setToken('');
    setCurrentUser('');
    setStudents([]);
    setName('');
    setCourse('');
    setEditingStudentId(null);
    setLoginVisible(false);

    if (reason) notify(reason, 'info');
  }, []);

  const fetchStudents = useCallback(
    async (activeToken = token) => {
      if (!activeToken) return false;

      try {
        const response = await api.get('/students', {
          headers: {
            Authorization: `Bearer ${activeToken}`
          }
        });

        setStudents(response.data.students);
        return true;
      } catch (error) {
        if (
          error.response?.status === 401 ||
          error.response?.status === 403
        ) {
          logout('Your session has expired. Please sign in again.');
        } else {
          notify(
            getErrorMessage(error, 'Unable to load student records.'),
            'error'
          );
        }

        return false;
      }
    },
    [token, logout]
  );

  useEffect(() => {
    if (token) fetchStudents(token);
  }, [token, fetchStudents]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setBusy(true);

    try {
      const response = await api.post('/login', {
        username: username.trim(),
        password
      });

      const receivedToken = response.data.token;

      localStorage.setItem('token', receivedToken);
      localStorage.setItem('username', response.data.username);

      setToken(receivedToken);
      setCurrentUser(response.data.username);
      setPassword('');
      setLoginVisible(false);
      setMessage('');
    } catch (error) {
      notify(getErrorMessage(error, 'Unable to sign in.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancelEdit = () => {
    setEditingStudentId(null);
    setName('');
    setCourse('');
  };

  const editStudent = (student) => {
    setEditingStudentId(student.id);
    setName(student.name);
    setCourse(student.course);

    document.getElementById('student-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    });
  };

  const saveStudent = async (event) => {
    event.preventDefault();

    const cleanName = name.trim();
    const cleanCourse = course.trim();

    if (!cleanName || !cleanCourse) return;

    setBusy(true);

    try {
      if (editingStudentId !== null) {
        await api.put(
          `/students/${editingStudentId}`,
          {
            name: cleanName,
            course: cleanCourse
          },
          authConfig
        );

        setEditingStudentId(null);
        setName('');
        setCourse('');

        await fetchStudents();

        showPopup(
          'Student Updated!',
          'The student record has been successfully updated.',
          'success'
        );
      } else {
        await api.post(
          '/students',
          {
            name: cleanName,
            course: cleanCourse
          },
          authConfig
        );

        setName('');
        setCourse('');

        await fetchStudents();

        showPopup(
          'Student Added!',
          'The new student record has been added successfully.',
          'success'
        );
      }
    } catch (error) {
      if (error.response?.status === 409) {
        showPopup(
          'Duplicate Record!',
          'A student with the same name and course already exists. No duplicate record was created.',
          'error',
          error.response.data?.duplicateStudent || {
            name: cleanName,
            course: cleanCourse
          }
        );
      } else {
        showPopup(
          'Operation Failed',
          getErrorMessage(error, 'Unable to save the student record.'),
          'error'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const deleteStudent = async (id) => {
    if (!window.confirm('Are you sure you want to delete this student?')) {
      return;
    }

    setBusy(true);

    try {
      await api.delete(`/students/${id}`, authConfig);

      if (editingStudentId === id) cancelEdit();

      await fetchStudents();
      notify('Student record deleted successfully.', 'success');
    } catch (error) {
      notify(getErrorMessage(error, 'Unable to delete student.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const closeLogin = () => {
    setLoginVisible(false);
    setPassword('');
    setMessage('');
  };

  return (
    <main className={`app-shell ${token ? 'dashboard-mode' : 'landing-mode'}`}>

      {/* NAVIGATION */}
      <nav className="cinema-nav">
        <a className="nav-brand" href="#home" aria-label="StudentDesk home">
          <span className="nav-monogram">SD</span>
          <span className="nav-brand-name">
            Student<span>Desk</span>
          </span>
        </a>

        <div className="nav-links">
          <a href="#home">Overview</a>
          {token && <a href="#records">Records</a>}
          {token && <a href="#manage">Manage</a>}
        </div>

        <div className="nav-right">
          {token ? (
            <>
              <span className="nav-user">
                <span className="live-dot" />
                {currentUser || 'Admin'}
              </span>
              <button
                className="nav-contact"
                onClick={() => logout('You have been signed out.')}
                disabled={busy}
              >
                Sign out
              </button>
            </>
          ) : (
            <button
              className="nav-contact"
              onClick={() => setLoginVisible(true)}
            >
              Sign in <span>↗</span>
            </button>
          )}
        </div>
      </nav>

      {/* CINEMATIC LANDING PAGE */}
      {!token && (
        <section className="landing-hero" id="home">
          <div className="hero-image-wrap">
            <div className="portrait-backlight" />
            <img
              className="hero-portrait"
              src="/studentdesk-hero.png"
              alt="E. Krishna Rao Patro"
              onError={(event) => {
                console.error('StudentDesk portrait failed to load:', event.currentTarget.src);
              }}
            />
          </div>

          <div className="hero-shade" />
          <div className="hero-grain" />

          <div className="hero-copy-block">
            <div className="hero-kicker">
              <span className="live-dot" />
              STUDENT RECORD MANAGEMENT SYSTEM
            </div>

            <h1>
              Student
              <br />
              <span>Desk.</span>
            </h1>

            <p className="hero-description">
              A smarter space to manage student records.
              <br />
              Secure access, simple operations and complete control.
            </p>

            <button
              className="hero-cta"
              onClick={() => setLoginVisible(true)}
            >
              Enter workspace
              <span>↗</span>
            </button>
          </div>

          <div className="hero-side-label">
            SECURE · SIMPLE · STRUCTURED
          </div>

          <div className="hero-bottom">
            <div className="hero-bottom-left">
              <span className="hero-index">01 / 01</span>
              <span className="hero-divider" />
              <span>ACADEMIC MANAGEMENT</span>
            </div>

            <div className="hero-bottom-right">
              <span>REACT</span>
              <span>EXPRESS</span>
              <span>JWT SECURITY</span>
            </div>
          </div>
        </section>
      )}

      {/* LOGIN MODAL */}
      {!token && loginVisible && (
        <div className="login-overlay" onClick={closeLogin}>
          <section
            className="login-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="login-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              className="login-close"
              onClick={closeLogin}
              aria-label="Close login"
            >
              ×
            </button>

            <div className="login-modal-top">
              <span className="login-modal-mark">SD</span>
              <span>STUDENTDESK ACCESS</span>
            </div>

            <p className="login-eyebrow">YOUR WORKSPACE</p>

            <h2 id="login-title">
              Welcome
              <br />
              <span>back.</span>
            </h2>

            <p className="login-subtitle">
              Sign in to access your student management dashboard.
            </p>

            {message && (
              <div className={`login-notice ${messageType}`}>
                {message}
              </div>
            )}

            <form onSubmit={handleLogin} className="cinema-form">
              <label htmlFor="username">USERNAME</label>
              <input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter username"
                required
              />

              <label htmlFor="password">PASSWORD</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter password"
                required
              />

              <button className="login-submit" type="submit" disabled={busy}>
                {busy ? 'AUTHENTICATING...' : 'ACCESS WORKSPACE'}
                <span>↗</span>
              </button>
            </form>

            <div className="login-demo">
              <span>DEMO ACCESS</span>
              <p>admin <i>·</i> admin123</p>
            </div>
          </section>
        </div>
      )}

      {/* DASHBOARD */}
      {token && (
        <section className="workspace" id="home">
          <div className="workspace-heading">
            <div>
              <p className="workspace-kicker">CONTROL CENTRE / 01</p>
              <h1>
                Student<span> records.</span>
              </h1>
              <p className="workspace-description">
                Manage your academic directory from one secure workspace.
              </p>
            </div>

            <div className="workspace-session">
              <span className="live-dot" />
              SESSION ACTIVE
              <small>{currentUser || 'Admin'}</small>
            </div>
          </div>

          <div className="workspace-stats">
            <div className="workspace-stat">
              <span>01 / TOTAL RECORDS</span>
              <strong>{String(students.length).padStart(2, '0')}</strong>
              <small>Students in directory</small>
            </div>

            <div className="workspace-stat">
              <span>02 / AUTHENTICATION</span>
              <strong>JWT</strong>
              <small>Protected API session</small>
            </div>

            <div className="workspace-stat">
              <span>03 / ACCESS LEVEL</span>
              <strong>ADMIN</strong>
              <small>Full record management</small>
            </div>
          </div>

          <div className="workspace-grid">
            {/* ADD / EDIT */}
            <section className="workspace-panel" id="manage">
              <div className="panel-topline">
                <span>
                  {editingStudentId !== null ? 'EDIT EXISTING' : 'CREATE NEW'}
                </span>
                <span>
                  {editingStudentId !== null
                    ? `ID / ${editingStudentId}`
                    : 'FORM / 01'}
                </span>
              </div>

              <h2>
                {editingStudentId !== null ? 'Edit student.' : 'Add student.'}
              </h2>

              <p className="panel-description">
                {editingStudentId !== null
                  ? 'Update the information associated with this record.'
                  : 'Add a new student to your academic directory.'}
              </p>

              <form
                id="student-form"
                className="cinema-form workspace-form"
                onSubmit={saveStudent}
              >
                <label htmlFor="student-name">STUDENT NAME</label>
                <input
                  id="student-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Enter full name"
                  maxLength={80}
                  required
                />

                <label htmlFor="student-course">COURSE / DEPARTMENT</label>
                <input
                  id="student-course"
                  value={course}
                  onChange={(event) => setCourse(event.target.value)}
                  placeholder="Enter course"
                  maxLength={80}
                  required
                />

                <button className="login-submit" type="submit" disabled={busy}>
                  {busy
                    ? 'PROCESSING...'
                    : editingStudentId !== null
                      ? 'UPDATE STUDENT'
                      : 'ADD STUDENT'}
                  <span>↗</span>
                </button>

                {editingStudentId !== null && (
                  <button
                    type="button"
                    className="cancel-edit"
                    onClick={cancelEdit}
                    disabled={busy}
                  >
                    CANCEL EDITING
                  </button>
                )}
              </form>
            </section>

            {/* STUDENT DIRECTORY */}
            <section className="workspace-panel records-panel" id="records">
              <div className="panel-topline">
                <span>ACADEMIC DIRECTORY</span>
                <button
                  className="text-action"
                  onClick={() => fetchStudents()}
                  disabled={busy}
                >
                  ↻ REFRESH
                </button>
              </div>

              <div className="records-heading">
                <h2>All students.</h2>
                <span>{students.length} RECORDS</span>
              </div>

              {message && (
                <div className={`dashboard-notice ${messageType}`}>
                  {message}
                </div>
              )}

              <div className="records-table-wrap">
                <table className="records-table">
                  <thead>
                    <tr>
                      <th>IDENTIFIER</th>
                      <th>STUDENT</th>
                      <th>COURSE</th>
                      <th>ACTIONS</th>
                    </tr>
                  </thead>

                  <tbody>
                    {students.length > 0 ? (
                      students.map((student) => (
                        <tr key={student.id}>
                          <td className="record-id">
                            #{String(student.id).padStart(3, '0')}
                          </td>
                          <td className="record-name">{student.name}</td>
                          <td className="record-course">{student.course}</td>
                          <td>
                            <div className="record-actions">
                              <button
                                className="record-edit"
                                onClick={() => editStudent(student)}
                                disabled={busy}
                              >
                                Edit
                              </button>
                              <button
                                className="record-delete"
                                onClick={() => deleteStudent(student.id)}
                                disabled={busy}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="4" className="records-empty">
                          No student records available. Add your first student.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="records-footer">
                <span>STUDENT DIRECTORY</span>
                <span>END OF LIST / {students.length}</span>
              </div>
            </section>
          </div>
        </section>
      )}

      {/* FOOTER */}
      <footer className="cinema-footer">
        <span>STUDENTDESK © 2026</span>
        <span>DESIGNED FOR ACADEMIC MANAGEMENT</span>
        <span>REACT / EXPRESS / JWT</span>
      </footer>

      {/* DUPLICATE / SUCCESS POPUP */}
      {popup.show && (
        <div className="glass-overlay" onClick={closePopup}>
          <div
            className={`glass-modal ${popup.type}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="popup-title"
            aria-describedby="popup-message"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="glass-content">
              <div className="popup-status">
                <span className="popup-status-dot" />
                {popup.type === 'error'
                  ? 'DUPLICATE VALIDATION'
                  : 'OPERATION SUCCESSFUL'}
              </div>

              <div className={`glass-icon ${popup.type}`}>
                <div className="neon-ring" />
                <span>{popup.type === 'error' ? '!' : '✓'}</span>
              </div>

              <h2 id="popup-title">{popup.title}</h2>
              <p id="popup-message">{popup.message}</p>

              {popup.type === 'error' && popup.duplicateStudent && (
                <div className="duplicate-details">
                  <h3>MATCHING STUDENT DETAILS</h3>

                  <div>
                    <span>Student name</span>
                    <strong>{popup.duplicateStudent.name}</strong>
                  </div>

                  <div>
                    <span>Course</span>
                    <strong>{popup.duplicateStudent.course}</strong>
                  </div>

                  {popup.duplicateStudent.id && (
                    <div>
                      <span>Existing record ID</span>
                      <strong>#{popup.duplicateStudent.id}</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="popup-footnote">
                {popup.type === 'error'
                  ? 'No duplicate student record was created.'
                  : 'Your changes have been saved.'}
              </div>

              <button
                className={`glass-button ${popup.type}`}
                onClick={closePopup}
                autoFocus
              >
                {popup.type === 'error' ? 'GOT IT' : 'CONTINUE'}
                <span>→</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
