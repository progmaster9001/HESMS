import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import ColorSchemeToggle from '../Layout/ColorSchemeToggle';
import { ERROR_CODES } from '../api/errors';
import { APP_DESCRIPTION, APP_NAME, LOGO_URL } from '../constants/brand';
import { login } from '../hooks/useSession';
import { getErrorMessage } from '../utils/apiErrors';
import LoginShowcase from './LoginShowcase';
import classes from './Login.module.css';

/**
 * The sign-in screen, shown instead of the app until someone logs in: username + password, and
 * nothing else (no sign-up or password reset). Credentials are checked by the API (POST
 * /auth/login); success starts the session, which swaps this screen for the app. A rejection
 * shows one generic message, so it doesn't reveal which half was wrong. Signing in always opens
 * Home, whatever address the browser was on (an old link, the page someone was signed out from).
 *
 * Two halves: the form, under the app's logo and name (files — constants/brand.js and
 * public/brand/), and a green showcase of the app beside it (LoginShowcase, wide screens only).
 *
 *   <Login />
 */
export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      // On success: go to Home first, then the session takes over and this screen unmounts.
      await login(username, password, { onSuccess: () => navigate('/home', { replace: true }) });
    } catch (failure) {
      setSubmitting(false);
      setError(
        failure.code === ERROR_CODES.UNAUTHORIZED
          ? 'Incorrect username or password.'
          : getErrorMessage(failure, 'Unable to sign in. Please try again.')
      );
      setPassword('');
    }
  };

  const clearError = () => error && setError('');

  return (
    <div className={classes.page}>
      <div className={classes.frame}>
        <main className={classes.formSide}>
          <header className={classes.header}>
            <div className={classes.brand}>
              <img src={LOGO_URL} alt="" className={classes.logo} />
              <span className={classes.brandName}>{APP_NAME}</span>
            </div>
            <ColorSchemeToggle tooltipPosition="left" />
          </header>

          <div className={classes.formArea}>
            <form onSubmit={handleSubmit} noValidate className={classes.form}>
              <Stack gap="md">
                <div className={classes.intro}>
                  <Title order={1} className={classes.title}>
                    Welcome back
                  </Title>
                  <Text size="sm" c="dimmed">
                    Enter your username and password to sign in.
                  </Text>
                </div>

                {error && (
                  <Alert color="red" variant="light" radius="md" role="alert">
                    {error}
                  </Alert>
                )}

                <TextInput
                  label="Username"
                  variant="filled"
                  autoComplete="username"
                  data-autofocus
                  autoFocus
                  value={username}
                  onChange={(e) => {
                    setUsername(e.currentTarget.value);
                    clearError();
                  }}
                />
                <PasswordInput
                  label="Password"
                  variant="filled"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.currentTarget.value);
                    clearError();
                  }}
                />

                <Button type="submit" fullWidth loading={submitting} disabled={!username.trim() || !password}>
                  Sign in
                </Button>
              </Stack>
            </form>
          </div>

          <footer className={classes.footer}>
            <Text size="xs" c="dimmed">
              © {new Date().getFullYear()} {APP_NAME} · {APP_DESCRIPTION}
            </Text>
          </footer>
        </main>

        <LoginShowcase />
      </div>
    </div>
  );
}
