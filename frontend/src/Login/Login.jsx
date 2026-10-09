import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import ColorSchemeToggle from '../Layout/ColorSchemeToggle';
import { ERROR_CODES } from '../api/errors';
import { APP_NAME, LOGO_URL } from '../constants/brand';
import { login } from '../hooks/useSession';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './Login.module.css';

/**
 * The sign-in screen, shown instead of the app until someone logs in: username + password, and
 * nothing else (no sign-up or password reset). Credentials are checked by the API (POST
 * /auth/login); success starts the session, which swaps this screen for the app. A rejection
 * shows one generic message, so it doesn't reveal which half was wrong. Signing in always opens
 * Home, whatever address the browser was on (an old link, the page someone was signed out from).
 *
 * A card in the middle of a green gradient page: the app's logo and name (files — constants/brand.js
 * and public/brand/), then the form.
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
      <Paper component="main" radius="lg" className={classes.card}>
        <div className={classes.themeToggle}>
          <ColorSchemeToggle tooltipPosition="left" />
        </div>
        <div className={classes.brand}>
          <img src={LOGO_URL} alt="" className={classes.logo} />
          <span className={classes.brandName}>{APP_NAME}</span>
        </div>

        <form onSubmit={handleSubmit} noValidate>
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
      </Paper>
    </div>
  );
}
