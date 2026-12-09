import { Check } from "lucide-react";

const STEPS = ["Create account", "Verify email", "Verify phone"];

export default function ProgressSteps({
  currentStep,
  steps = STEPS,
  heading = "Account setup",
  ariaLabel = "Account setup progress",
  className = "",
  onStepSelect,
  canNavigateToStep,
}) {
  const remaining = steps.length - currentStep;

  return <nav className={`account-setup-progress ${className}`.trim()} aria-label={ariaLabel}>
    <div className="account-setup-progress-heading">
      <strong>{heading}</strong>
      <span>Step {currentStep} of {steps.length} · {remaining ? `${remaining} ${remaining === 1 ? "step" : "steps"} remaining` : "Final step"}</span>
    </div>
    <ol style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((label, index) => {
        const step = index + 1;
        const complete = step < currentStep;
        const active = step === currentStep;
        const canNavigate = onStepSelect && (canNavigateToStep ? canNavigateToStep(step) : step <= currentStep);
        return <li
          key={label}
          className={`${complete ? "is-complete" : ""}${active ? " is-active" : ""}${index > 0 && index < currentStep ? " is-connected" : ""}`}
          aria-current={active ? "step" : undefined}
        >
          {onStepSelect
            ? <button type="button" className="account-setup-progress-action" disabled={!canNavigate} onClick={() => onStepSelect(step)}>
              <span className="account-setup-progress-point" aria-hidden="true">{complete ? <Check size={14} strokeWidth={2.5} /> : step}</span>
              <span className="account-setup-progress-label">{label}</span>
            </button>
            : <>
              <span className="account-setup-progress-point" aria-hidden="true">{complete ? <Check size={14} strokeWidth={2.5} /> : step}</span>
              <span className="account-setup-progress-label">{label}</span>
            </>}
        </li>;
      })}
    </ol>
  </nav>;
}
