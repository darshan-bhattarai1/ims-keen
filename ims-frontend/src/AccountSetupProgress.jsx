import { Check } from "lucide-react";

const STEPS = ["Create account", "Verify email", "Verify phone"];

export default function AccountSetupProgress({ currentStep }) {
  const remaining = STEPS.length - currentStep;

  return <nav className="account-setup-progress" aria-label="Account setup progress">
    <div className="account-setup-progress-heading">
      <strong>Account setup</strong>
      <span>Step {currentStep} of {STEPS.length} · {remaining ? `${remaining} ${remaining === 1 ? "step" : "steps"} remaining` : "Final step"}</span>
    </div>
    <ol>
      {STEPS.map((label, index) => {
        const step = index + 1;
        const complete = step < currentStep;
        const active = step === currentStep;
        return <li
          key={label}
          className={`${complete ? "is-complete" : ""}${active ? " is-active" : ""}${index > 0 && index < currentStep ? " is-connected" : ""}`}
          aria-current={active ? "step" : undefined}
        >
          <span className="account-setup-progress-point" aria-hidden="true">
            {complete ? <Check size={14} strokeWidth={2.5} /> : step}
          </span>
          <span className="account-setup-progress-label">{label}</span>
        </li>;
      })}
    </ol>
  </nav>;
}
