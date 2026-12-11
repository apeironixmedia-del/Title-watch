import { brand } from "@/lib/brand";

export const metadata = { title: "Terms" };

export default function Terms() {
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 760 }}>
        <h1 style={{ fontSize: 40 }}>Terms of service</h1>
        <p className="note">Draft for review by a lawyer before launch.</p>
        <h3 style={{ marginTop: 28 }}>What the service is</h3>
        <p>{brand.name} compares satellite images of land you ask us to monitor and tells you what changes we see. It is an early warning service.</p>
        <h3>What it is not</h3>
        <p>It is not a legal opinion on title, a land registry search, or an official survey. Boundaries drawn from survey plan coordinates are approximate. Only a qualified lawyer can advise on title, and only a SURCON-registered surveyor can confirm boundaries.</p>
        <h3>Limits of satellite imagery</h3>
        <p>How often new images are available depends on the area and the weather. Cloud, shadow and image age can hide activity. We report the date of every image we use.</p>
        <h3>Your information</h3>
        <p>You confirm you are the owner of the land or are authorised by the owner to have it monitored.</p>
      </div>
    </section>
  );
}
