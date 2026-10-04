import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import ColorSchemeToggle from '../Layout/ColorSchemeToggle';
import { CalendarIcon } from '../Layout/Icons';
import { ERROR_CODES } from '../api/errors';
import { login } from '../hooks/useSession';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './Login.module.css';

/**
 * The sign-in screen, shown instead of the app until someone logs in: username + password, and
 * nothing else (no sign-up or password reset). Credentials are checked by the API (POST
 * /auth/login); success starts the session, which swaps this screen for the app. A rejection
 * shows one generic message, so it doesn't reveal which half was wrong. Signing in always opens
 * Home, whatever address the browser was on (an old link, the page someone was signed out from). The logo and name come
 * from Settings, the same as the sidebar's.
 *
 *   <Login logoImage={...} appName={...} />
 */
export default function Login({ logoImage, appName }) {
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
      <div className={classes.themeToggle}>
        <ColorSchemeToggle tooltipPosition="left" />
      </div>
      <Paper withBorder radius="lg" shadow="sm" className={classes.card}>
        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="md">
            <div className={classes.brand}>
              <div className={classes.logo} data-default={!logoImage || undefined}>
                {logoImage ? <img src={logoImage} alt="" className={classes.logoImage} /> : <CalendarIcon width={28} height={28} />}
              </div>
              <Title order={2} className={classes.title}>
                {appName || 'Sign in'}
              </Title>
              <Text size="sm" c="dimmed" ta="center">
                {appName ? 'Sign in to continue' : 'Employee and Scheduling Management System'}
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
