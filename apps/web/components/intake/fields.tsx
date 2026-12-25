import { Input } from '@/components/ui/input';

const TEXTAREA =
  'flex min-h-[72px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function ErrorMsg({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <span data-error className="mt-1 block text-xs text-destructive">
      {msg}
    </span>
  );
}

export function Row({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>;
}

export function Group({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

interface TextFieldProps {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  required?: boolean;
  error?: string;
  type?: string;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  multiline?: boolean;
}

export function TextField({
  label,
  value,
  onChange,
  required,
  error,
  multiline,
  maxLength = 150,
  ...input
}: TextFieldProps) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </span>
      {multiline ? (
        <textarea
          className={TEXTAREA}
          value={value ?? ''}
          maxLength={maxLength}
          placeholder={input.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          {...input}
          maxLength={maxLength}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      <ErrorMsg msg={error} />
    </label>
  );
}

/** One question with a few answers to pick from. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  required,
  error,
}: {
  label: string;
  value?: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  required?: boolean;
  error?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([option, text]) => (
          <label
            key={option}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
              value === option ? 'border-primary bg-primary/10 font-medium' : 'border-input'
            }`}
          >
            <input
              type="radio"
              className="sr-only"
              checked={value === option}
              onChange={() => onChange(option)}
            />
            {text}
          </label>
        ))}
      </div>
      <ErrorMsg msg={error} />
    </fieldset>
  );
}

export const YES_NO = [
  ['yes', 'Yes'],
  ['no', 'No'],
] as const;

export function Tick({
  checked,
  onChange,
  children,
}: {
  checked?: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

/** A list of things to tick, two to a row. */
export function TickList({
  options,
  selected = [],
  onChange,
}: {
  options: string[];
  selected?: string[];
  onChange: (selected: string[]) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map((option) => (
        <Tick
          key={option}
          checked={selected.includes(option)}
          onChange={(on) =>
            onChange(on ? [...selected, option] : selected.filter((s) => s !== option))
          }
        >
          {option}
        </Tick>
      ))}
    </div>
  );
}
