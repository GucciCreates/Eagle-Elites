'use client';

import { useState } from 'react';
import { Field, linkClass } from '@/components/auth/form-ui';
import { suggestEmail, validateEmail } from '@/lib/auth/form';

/** The student's email, with a question when it looks misspelled ("Did you mean ali@gmail.com?"). */
export default function EmailField({ value, error, ask = false, valid = false, onChange, onError, onKeep }: {
  value: string;
  error?: string;
  /** Ask now, even while they are still in the box. */
  ask?: boolean;
  valid?: boolean;
  onChange: (value: string) => void;
  onError: (error: string | undefined) => void;
  /** They say the spelling is right. */
  onKeep?: () => void;
}) {
  const [left, setLeft] = useState(false);
  const [kept, setKept] = useState('');
  const meant = (left || ask) && kept !== value ? suggestEmail(value) : null;
  return (
    <div>
      <Field
        id="email"
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(event) => {
          setLeft(false);
          onChange(event.target.value);
        }}
        onBlur={() => {
          setLeft(true);
          if (value) onError(validateEmail(value));
        }}
        error={error}
        valid={valid && !meant}
        placeholder="you@example.com"
        required
      />
      <div role="status">
        {meant && (
          <div className="ee-enter mt-2 rounded-xl border border-yellow-400/60 bg-yellow-400/10 px-3.5 pb-1 pt-2.5 text-sm text-yellow-100">
            <p>Did you mean <b className="break-all">{meant}</b>?</p>
            <div className="flex gap-5">
              <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => { onError(undefined); onChange(meant); }}>Yes, fix it</button>
              <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => { setKept(value); onKeep?.(); }}>No, mine is right</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
