import type { Money } from './money';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BET_INPUT_ERRORS, parseBetInput, type BetInputError } from './betLadder';

interface BetValueInputProps {
  /** Current bet as shown in the HUD (keeps each slot's own look). */
  children: ReactNode;
  disabled?: boolean;
  title?: string;
  className?: string;
  /** Start in typing mode (e.g. inside a bet picker). */
  autoEdit?: boolean;
  /** Applies a typed bet; returns the error or null when accepted. */
  onCommit: (value: Money | null) => BetInputError | null;
}

/**
 * Tap/click the HUD bet value to type a bet (`50B`, `2.5T`, `750k`). Same footprint as the value:
 * the input inherits the font and fills the button box, so the HUD never reflows.
 */
export function BetValueInput({ children, disabled = false, title, className = '', autoEdit = false, onCommit }: BetValueInputProps) {
  const [editing, setEditing] = useState(autoEdit);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);
  useEffect(() => {
    if (disabled) setEditing(false);
  }, [disabled]);

  const commit = () => {
    if (text.trim() === '') {
      setEditing(false);
      return;
    }
    const err = onCommit(parseBetInput(text));
    if (err) {
      setError(BET_INPUT_ERRORS[err]);
      inputRef.current?.select();
      return;
    }
    setError(null);
    setEditing(false);
  };

  if (editing) {
    return (
      <span className={`relative inline-flex min-w-0 items-center justify-center ${className}`}>
        <input
          ref={inputRef}
          value={text}
          inputMode="text"
          enterKeyHint="done"
          autoComplete="off"
          spellCheck={false}
          maxLength={72}
          aria-label="Aposta personalizada (ex.: 50B, 2.5T)"
          aria-invalid={error ? 'true' : 'false'}
          placeholder="ex. 50B"
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit();
            else if (e.key === 'Escape') {
              setError(null);
              setEditing(false);
            }
          }}
          onBlur={() => {
            setError(null);
            setEditing(false);
          }}
          className={`w-full min-w-0 rounded border bg-black/60 px-1 text-center font-[inherit] text-[length:inherit] font-bold leading-none text-white outline-none placeholder:text-white/35 ${
            error ? 'border-red-400/80' : 'border-white/30 focus:border-[#FFE484]/70'
          }`}
          style={{ height: '100%', minHeight: '1.4em', maxWidth: '9ch' }}
        />
        {error && (
          <span
            role="alert"
            className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1 -translate-x-1/2 whitespace-nowrap rounded bg-red-600/90 px-1.5 py-0.5 text-[10px] font-bold leading-tight text-white"
          >
            {error}
          </span>
        )}
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      title={title ? `${title} · toque para escrever a aposta` : 'Toque para escrever a aposta'}
      onClick={() => {
        setText('');
        setError(null);
        setEditing(true);
      }}
      className={`min-w-0 cursor-text bg-transparent p-0 text-inherit disabled:cursor-default ${className}`}
    >
      {children}
    </button>
  );
}
