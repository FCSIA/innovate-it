"use client";
import { Slot } from "@radix-ui/react-slot";
import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";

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

export function PasswordInput({ id, label, autoComplete, minimum }: {
  id: string; label: string; autoComplete: string; minimum?: number;
}) {
  const [visible, setVisible] = useState(false);
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="password-field">
      <Input id={id} name={id} type={visible ? "text" : "password"} autoComplete={autoComplete}
        required minLength={minimum} maxLength={256} spellCheck={false} autoCapitalize="none" />
      <button className="password-toggle" type="button" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
        aria-controls={id} aria-pressed={visible} onClick={() => setVisible(value => !value)}>
        {visible ? <EyeOff aria-hidden size={19} /> : <Eye aria-hidden size={19} />}
      </button>
    </div>
  </div>;
}
