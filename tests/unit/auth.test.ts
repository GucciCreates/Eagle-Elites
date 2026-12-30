import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MIN_LENGTH,
  friendlyAuthError,
  normalizeEmail,
  passwordStrength,
  suggestEmail,
  validateConfirmPassword,
  validateEmail,
  validateNewPassword,
} from '@/lib/auth/form';
import { getPostLoginPath } from '@/lib/auth/post-login-path';

describe('sign-in routing by application status', () => {
  it.each([
    ['active', '/dashboard'],
    ['payment_pending', '/onboarding/photos'],
    ['pending', '/onboarding/photos'],
    ['rejected', '/onboarding/pending'],
    ['incomplete', '/onboarding/profile'],
    [null, '/onboarding/profile'],
  ])('%s → %s', (status, path) => {
    expect(getPostLoginPath(status)).toBe(path);
  });
});

describe('form validation', () => {
  it('requires passwords of at least 8 characters', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(validateNewPassword('1234567')).toMatch(/at least 8/);
    expect(validateNewPassword('blue-van-7')).toBeUndefined();
    expect(validateNewPassword('')).toBeDefined();
  });

  it.each(['12345678', '87654321', 'aaaaaaaa', 'abababab', 'abcdefgh', 'qwertyui', 'Password1', 'password123!', 'pakistan786', 'EaglesElite1', 'qwerty123'])('refuses the easy password %s', (value) => {
    expect(validateNewPassword(value)).toMatch(/too easy to guess/);
  });
  it.each(['mypassword-blue', 'pakistanzindabad', 'studentlife22', '03001234567', 'wahcantt88'])('allows %s', (value) => {
    expect(validateNewPassword(value)).toBeUndefined();
  });

  it.each([
    ['Ali@gmial.com', 'ali@gmail.com'], ['ali@gmal.com', 'ali@gmail.com'], ['ali@gmaill.com', 'ali@gmail.com'], ['ali@gmail.co', 'ali@gmail.com'],
    ['ali@gmail.con', 'ali@gmail.com'], ['ali@yaho.com', 'ali@yahoo.com'], ['ali@hotmial.com', 'ali@hotmail.com'], ['ali@outlok.com', 'ali@outlook.com'],
  ])('%s was meant as %s', (typed, meant) => {
    expect(suggestEmail(typed)).toBe(meant);
  });
  it.each(['ali@gmail.com', 'ali@yahoo.com', 'ali@nust.edu.pk', 'ali@students.au.edu.pk', 'ali@ymail.com', 'ali@mail.com', 'ali@yahoo.co.uk', 'ali', 'ali@', ''])('leaves %s alone', (typed) => {
    expect(suggestEmail(typed)).toBeNull();
  });

  it('says how long to wait, and never shows the server’s own words', () => {
    expect(friendlyAuthError(new Error('For security purposes, you can only request this after 43 seconds.'), 'x')).toBe('Please wait 43 seconds, then try again.');
    expect(friendlyAuthError(new Error('Database error saving new user'), 'Sign up failed.')).toBe('Sign up failed.');
    expect(friendlyAuthError(new Error('Email address "a@b.c" is invalid'), 'x')).toMatch(/check the spelling/);
    expect(friendlyAuthError(new Error('User is banned'), 'x')).toMatch(/switched off/);
  });

  it('checks confirmation matches', () => {
    expect(validateConfirmPassword('abcdefgh', 'abcdefgh')).toBeUndefined();
    expect(validateConfirmPassword('abcdefgh', 'abcdefgx')).toMatch(/do not match/);
  });

  it('normalises and validates email', () => {
    expect(normalizeEmail('  Ali@Example.COM ')).toBe('ali@example.com');
    expect(validateEmail('ali@example.com')).toBeUndefined();
    expect(validateEmail('ali@')).toBeDefined();
  });

  it('turns auth errors into friendly messages', () => {
    expect(friendlyAuthError(new Error('Invalid login credentials'), 'x')).toMatch(/don’t match/);
    expect(friendlyAuthError(new Error('Failed to fetch'), 'x')).toMatch(/connection/);
    expect(friendlyAuthError(null, 'fallback')).toBe('fallback');
  });
});

describe('password strength', () => {
  it.each([
    ['', 0, ''],
    ['Ab1!', 1, 'Too short'],
    ['abcdefgh', 1, 'Too easy to guess'],
    ['bluevans', 1, 'Weak'],
    ['abcdefg1', 2, 'Fair'],
    ['Abcdefg1', 3, 'Good'],
    ['Abcdefghijk1', 4, 'Strong'],
  ])('%s → %i %s', (value, score, label) => {
    expect(passwordStrength(value)).toEqual({ score, label });
  });
});
