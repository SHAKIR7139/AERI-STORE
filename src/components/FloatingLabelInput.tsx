import React, { useState } from 'react';

interface FloatingLabelInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: React.ReactNode;
  error?: string;
  helperText?: string;
}

export const FloatingLabelInput: React.FC<FloatingLabelInputProps> = ({
  label,
  icon,
  error,
  helperText,
  id,
  value,
  onChange,
  type = 'text',
  placeholder = ' ',
  className = '',
  required,
  ...props
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const inputId = id || `floating-input-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const hasValue = value !== undefined && value !== null && String(value).trim().length > 0;
  const isFloating = isFocused || hasValue;

  return (
    <div className="w-full max-w-full relative mb-1 box-border">
      <div className="relative flex items-center w-full max-w-full">
        {icon && (
          <div className="absolute left-3.5 z-10 text-slate-400 pointer-events-none transition-colors">
            {icon}
          </div>
        )}

        <input
          id={inputId}
          type={type}
          value={value}
          onChange={onChange}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder={placeholder}
          required={required}
          className={`peer w-full bg-slate-50 text-slate-900 border ${
            error
              ? 'border-red-500 focus:ring-2 focus:ring-red-200'
              : 'border-slate-300 focus:border-indigo-600 focus:bg-white focus:ring-2 focus:ring-indigo-100'
          } rounded-xl px-4 pt-5 pb-2 text-sm text-left outline-none transition-all duration-200 ${
            icon ? 'pl-10' : ''
          } ${className}`}
          {...props}
        />

        <label
          htmlFor={inputId}
          className={`absolute pointer-events-none transition-all duration-200 origin-left truncate max-w-[calc(100%-1.5rem)] ${
            icon ? 'left-10' : 'left-4'
          } ${
            isFloating
              ? 'top-1.5 text-[11px] font-semibold text-indigo-600 tracking-wide uppercase'
              : 'top-3.5 text-sm font-normal text-slate-500'
          }`}
        >
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      </div>

      {error && <p className="mt-1 text-xs text-red-500 font-medium pl-1">{error}</p>}
      {helperText && !error && (
        <p className="mt-1 text-xs text-slate-400 pl-1">{helperText}</p>
      )}
    </div>
  );
};

interface FloatingLabelSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: { value: string; label: string }[];
  icon?: React.ReactNode;
  error?: string;
}

export const FloatingLabelSelect: React.FC<FloatingLabelSelectProps> = ({
  label,
  options,
  icon,
  error,
  id,
  value,
  onChange,
  required,
  ...props
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const selectId = id || `floating-select-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const hasValue = value !== undefined && value !== null && String(value).trim().length > 0;
  const isFloating = isFocused || hasValue;

  return (
    <div className="w-full max-w-full relative mb-1 box-border">
      <div className="relative flex items-center w-full max-w-full">
        {icon && (
          <div className="absolute left-3.5 z-10 text-slate-400 pointer-events-none">
            {icon}
          </div>
        )}

        <select
          id={selectId}
          value={value}
          onChange={onChange}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          required={required}
          className={`peer w-full bg-slate-50 text-slate-900 border ${
            error
              ? 'border-red-500'
              : 'border-slate-300 focus:border-indigo-600 focus:bg-white focus:ring-2 focus:ring-indigo-100'
          } rounded-xl px-4 pt-5 pb-2 text-sm outline-none transition-all duration-200 appearance-none ${
            icon ? 'pl-10' : ''
          }`}
          {...props}
        >
          <option value="" disabled hidden></option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <label
          htmlFor={selectId}
          className={`absolute left-0 pointer-events-none transition-all duration-200 origin-left ${
            icon ? 'left-10' : 'left-4'
          } ${
            isFloating
              ? 'top-1.5 text-[11px] font-semibold text-indigo-600 tracking-wide uppercase'
              : 'top-3.5 text-sm font-normal text-slate-500'
          }`}
        >
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>

        <div className="absolute right-3.5 pointer-events-none text-slate-400">
          ▼
        </div>
      </div>
      {error && <p className="mt-1 text-xs text-red-500 font-medium pl-1">{error}</p>}
    </div>
  );
};
