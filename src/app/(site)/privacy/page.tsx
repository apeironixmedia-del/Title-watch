import { brand } from "@/lib/brand";

export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 760 }}>
        <h1 style={{ fontSize: 40 }}>Privacy</h1>
        <p className="note">Draft for review by a lawyer before launch. It should be checked against the Nigeria Data Protection Act 2023.</p>
        <h3 style={{ marginTop: 28 }}>What we collect</h3>
        <p>Your name, phone number, email address, the location and boundary of plots you ask us to monitor, title and survey details you give us, and documents you upload.</p>
        <h3>Why</h3>
        <p>To monitor your land, send you reports and alerts, refer you to a lawyer or surveyor when you ask, and run your account.</p>
        <h3>Who can see it</h3>
        <p>You and {brand.name}&apos;s monitoring team. We share plot details with a partner lawyer or surveyor only when you ask for a referral. We never sell your data.</p>
        <h3>Where it is stored</h3>
        <p>In encrypted databases and private file storage operated by our cloud providers. Documents can only be opened by you and our team.</p>
        <h3>Your rights</h3>
        <p>You can ask for a copy of your data, ask us to correct it, or ask us to delete your account and documents{brand.email ? <> by writing to <a href={`mailto:${brand.email}`}>{brand.email}</a></> : null}.</p>
      </div>
    </section>
  );
}
