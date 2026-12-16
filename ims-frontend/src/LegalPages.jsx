import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { messageOf } from "./api";

export const DEFAULT_LEGAL_DOCUMENTS = {
  privacyPolicy: {
    intro: "This policy explains how NK Gupta Stores uses information when you browse the store, create an account, or place an order.",
    sections: [
      {
        heading: "Information you provide",
        body: "We may collect your name, email address, phone number, delivery addresses, order details, and messages you send to our team.",
      },
      {
        heading: "How we use your information",
        body: "We use this information to manage your account, verify contact details, process and deliver orders, provide customer support, and respond to return or refund requests.",
      },
      {
        heading: "Browser storage",
        body: "Essential cookies support customer sign-in and temporary Google sign-in. The browser also stores a sign-in token and basic account details in local storage. Your cart, currency choice, product comparisons, and some interface preferences may also be stored locally.\n\nA first-party cookie remembers whether you selected Accept or Reject for up to 180 days. Optional analytics and advertising cookies are not currently used. Clearing this website's browser data may sign you out and remove saved shopping data or preferences.",
      },
      {
        heading: "Service providers",
        body: "We rely on service providers to operate the website, maintain store services, and support account verification. If you choose Google sign-in or Firebase-based email or phone authentication, those services may process the information needed to verify your sign-in under their own privacy terms. We receive the account details needed to create or maintain your store account.",
      },
      {
        heading: "Your choices and data requests",
        body: "You can update profile and address details from your account. To ask a question or request a correction or removal, contact the store team. Some order records may need to be retained for operational or legal reasons.",
      },
      {
        heading: "Keeping information safe",
        body: "We take reasonable steps to protect account and order information. No online service can guarantee absolute security.",
      },
    ],
  },
  termsAndConditions: {
    intro: "These terms apply when you use the NK Gupta Stores website, create an account, or place an order.",
    sections: [
      {
        heading: "Your account",
        body: "Provide accurate account and delivery information and keep your sign-in details secure. You are responsible for activity carried out through your account.",
      },
      {
        heading: "Age requirement",
        body: "You must be at least 18 years old to create a customer account or place an order through the store. By registering, you confirm that you meet this age requirement.",
      },
      {
        heading: "Products and orders",
        body: "Product details, prices, and availability may change. Placing an order is a request to purchase; the store will confirm its status and any necessary details through the website or your account.",
      },
      {
        heading: "Payment and delivery",
        body: "Available payment methods, delivery options, charges, and estimates are shown during checkout or confirmed by the store team. The online payment option is currently simulated and does not process a real payment; do not treat its status as confirmation that funds were transferred. Delivery timing may depend on location and product availability.",
      },
      {
        heading: "Returns and support",
        body: "Product-specific return information may appear on the product page. Contact the store team through your account for help with an order, return, or refund request.",
      },
      {
        heading: "Responsible use",
        body: "Do not misuse the website, interfere with its operation, or use an account to submit false or fraudulent orders.",
      },
      {
        heading: "Changes to these terms",
        body: "We may update these terms as store services change. The current version will be available on this page.",
      },
    ],
  },
};

export function normalizeLegalDocuments(documents = {}) {
  return Object.fromEntries(Object.entries(DEFAULT_LEGAL_DOCUMENTS).map(([key, fallback]) => {
    const saved = documents?.[key];
    const sections = Array.isArray(saved?.sections)
      ? saved.sections
        .filter((section) => typeof section?.heading === "string"
          && typeof section?.body === "string"
          && section.heading
          && section.body)
        .map(({ heading, body }) => ({ heading, body }))
      : [];
    return [key, {
      intro: typeof saved?.intro === "string" ? saved.intro : fallback.intro,
      sections: sections.length ? sections : fallback.sections.map((section) => ({ ...section })),
    }];
  }));
}

function useLegalDocument(key) {
  const [document, setDocument] = useState(DEFAULT_LEGAL_DOCUMENTS[key]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/public/legal-documents")
      .then(({ data }) => {
        if (!active) return;
        const content = (data?.data || data)?.[key];
        if (!content) return;
        setDocument(normalizeLegalDocuments({ [key]: content })[key]);
      })
      .catch((error) => {
        if (active) setLoadError(messageOf(error));
      });
    return () => { active = false; };
  }, [key]);

  return { document, loadError };
}

function LegalPage({ eyebrow, title, documentKey, footerContent }) {
  const { document, loadError } = useLegalDocument(documentKey);
  return <article className="store-legal-page">
    <div className="store-breadcrumb"><Link to="/home">Home</Link><span>/</span><b>{title}</b></div>
    <div className="store-legal-document">
      <header className="store-legal-heading">
        <span className="store-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{document.intro}</p>
      </header>
      {loadError && <p className="store-legal-load-error" role="status">The latest version could not be loaded. Showing the saved default text. {loadError}</p>}
      {document.sections.map(({ heading, body }, sectionIndex) => <section className="store-legal-section" key={`${heading}-${sectionIndex}`}>
        <h2>{heading}</h2>
        {body.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean).map((paragraph, paragraphIndex) => <p key={`${sectionIndex}-${paragraphIndex}`}>{paragraph}</p>)}
      </section>)}
      {footerContent}
      <p className="store-legal-contact">Questions? <Link to="/account?tab=messages">Contact the store team</Link>.</p>
    </div>
  </article>;
}

export function PrivacyPolicyPage() {
  return <LegalPage
    eyebrow="YOUR INFORMATION"
    title="Privacy Policy"
    documentKey="privacyPolicy"
    footerContent={<div className="store-cookie-preferences">
      <h2>Cookie preference</h2>
      <p>You can reopen the cookie choice banner at any time.</p>
      <button type="button" onClick={() => window.dispatchEvent(new Event("ims:show-cookie-preferences"))}>Review cookie choice</button>
    </div>}
  />;
}

export function TermsAndConditionsPage() {
  return <LegalPage
    eyebrow="SHOP WITH CONFIDENCE"
    title="Terms and Conditions"
    documentKey="termsAndConditions"
  />;
}
