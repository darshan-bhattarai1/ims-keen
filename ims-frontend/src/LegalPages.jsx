import { Link } from "react-router-dom";

function LegalPage({ eyebrow, title, intro, sections }) {
  return <article className="store-legal-page">
    <div className="store-breadcrumb"><Link to="/home">Home</Link><span>/</span><b>{title}</b></div>
    <div className="store-legal-document">
      <header className="store-legal-heading">
        <span className="store-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      {sections.map(({ heading, paragraphs, items }) => <section className="store-legal-section" key={heading}>
        <h2>{heading}</h2>
        {paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        {items && <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>}
      </section>)}
      <p className="store-legal-contact">Questions? <Link to="/account?tab=messages">Contact the store team</Link>.</p>
    </div>
  </article>;
}

export function PrivacyPolicyPage() {
  return <LegalPage
    eyebrow="YOUR INFORMATION"
    title="Privacy Policy"
    intro="This policy explains how NK Gupta Stores uses information when you browse the store, create an account, or place an order."
    sections={[
      {
        heading: "Information you provide",
        paragraphs: ["We may collect your name, email address, phone number, delivery addresses, order details, and messages you send to our team."],
      },
      {
        heading: "How we use your information",
        paragraphs: ["We use this information to manage your account, verify contact details, process and deliver orders, provide customer support, and respond to return or refund requests."],
      },
      {
        heading: "Browser storage",
        paragraphs: ["The store may save essential information in your browser, such as your cart and sign-in session, to keep shopping and account features working."],
      },
      {
        heading: "Service providers",
        paragraphs: ["We may use service providers to operate the store, support account verification, and maintain store services. Information is shared as needed for those services."],
      },
      {
        heading: "Your choices and data requests",
        paragraphs: ["You can update profile and address details from your account. To ask a question or request a correction or removal, contact the store team. Some order records may need to be retained for operational or legal reasons."],
      },
      {
        heading: "Keeping information safe",
        paragraphs: ["We take reasonable steps to protect account and order information. No online service can guarantee absolute security."],
      },
    ]}
  />;
}

export function TermsAndConditionsPage() {
  return <LegalPage
    eyebrow="SHOP WITH CONFIDENCE"
    title="Terms and Conditions"
    intro="These terms apply when you use the NK Gupta Stores website, create an account, or place an order."
    sections={[
      {
        heading: "Your account",
        paragraphs: ["Provide accurate account and delivery information and keep your sign-in details secure. You are responsible for activity carried out through your account."],
      },
      {
        heading: "Age requirement",
        paragraphs: ["You must be at least 18 years old to create a customer account or place an order through the store. By registering, you confirm that you meet this age requirement."],
      },
      {
        heading: "Products and orders",
        paragraphs: ["Product details, prices, and availability may change. Placing an order is a request to purchase; the store will confirm its status and any necessary details through the website or your account."],
      },
      {
        heading: "Payment and delivery",
        paragraphs: ["Available payment methods, delivery options, charges, and estimates are shown during checkout or confirmed by the store team. Delivery timing may depend on location and product availability."],
      },
      {
        heading: "Returns and support",
        paragraphs: ["Product-specific return information may appear on the product page. Contact the store team through your account for help with an order, return, or refund request."],
      },
      {
        heading: "Responsible use",
        paragraphs: ["Do not misuse the website, interfere with its operation, or use an account to submit false or fraudulent orders."],
      },
      {
        heading: "Changes to these terms",
        paragraphs: ["We may update these terms as store services change. The current version will be available on this page."],
      },
    ]}
  />;
}
