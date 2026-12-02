"use client";
import { Slot } from "@radix-ui/react-slot";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";

export function Button({ variant = "secondary", asChild, className, ...props }: ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "quiet" | "danger";
  asChild?: boolean;
}) {
  const Component = asChild ? Slot : "button";
  return <Component data-slot="button" className={["button", "button-" + variant, className].filter(Boolean).join(" ")}
    {...(asChild ? {} : { type: "button" })} {...props} />;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={["input", className].filter(Boolean).join(" ")} {...props} />;
}

export function PageHeading({ title, meta, description }: { title: string; meta?: ReactNode; description?: string }) {
  return <header className="page-heading">
    {meta && <div className="page-meta">{meta}</div>}
    <h1>{title}</h1>
    {description && <p className="muted">{description}</p>}
  </header>;
}

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && <p className="form-hint" id={id + "-hint"}>{hint}</p>}
  </div>;
}

export function SelectField({ label, children, value, onChange }: {
  label: string; children: ReactNode; value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  return <Field id={id} label={label}>
    <div className="select-control">
      <select id={id} className="input" value={value} onChange={event => onChange(event.target.value)}>{children}</select>
      <ChevronDown size={16} aria-hidden />
    </div>
  </Field>;
}

export function Feedback({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return <p className={"feedback " + tone} role={tone === "error" ? "alert" : "status"}>{children}</p>;
}

export function PasswordInput({ id, label, autoComplete, minimum, hint }: {
  id: string; label: string; autoComplete: string; minimum?: number; hint?: string;
}) {
  const [visible, setVisible] = useState(false);
  return <Field id={id} label={label} hint={hint}>
    <div className="password-field">
      <Input id={id} name={id} type={visible ? "text" : "password"} autoComplete={autoComplete}
        aria-describedby={hint ? id + "-hint" : undefined}
        required minLength={minimum} maxLength={256} spellCheck={false} autoCapitalize="none" />
      <button className="password-toggle" type="button" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        aria-controls={id} onClick={() => setVisible(value => !value)}>
        {visible ? <EyeOff aria-hidden size={18} /> : <Eye aria-hidden size={18} />}
      </button>
    </div>
  </Field>;
}
