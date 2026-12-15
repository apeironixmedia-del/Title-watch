import Link from "next/link";
import { HeroArt } from "@/components/HeroArt";
import { LeadForm } from "@/components/LeadForm";
import { brand, plans, naira } from "@/lib/brand";

const steps = [
  ["Send your survey plan", "We read the beacon coordinates and draw your exact boundary on satellite imagery. No site visit needed to start."],
  ["We watch from space", "Free Sentinel-2 images scan your plot about every 5 days for big changes, and Sentinel-1 radar keeps watching through the clouds of the rainy season. Our team then compares sharp satellite images, image by image."],
  ["You get a report", "A plain verdict with before-and-after pictures on WhatsApp and email: clear, watch, or alert."],
  ["Act early", "If something is happening, we connect you with a property lawyer or a registered surveyor the same day."],
];

const watchFor = [
  ["Bush clearing", "The first sign someone is preparing your land"],
  ["Sand-filling", "Common on wet land before building starts"],
  ["Fence or wall", "Someone marking the land as theirs"],
  ["Foundations and blocks", "Building has started"],
  ["New roads and tracks", "Access cut through or next to your plot"],
  ["Flooding and erosion", "Damage to the land itself"],
];

const buildPoints = [
  ["Stage by stage", "Clearing, foundation, DPC, walls, each decking, roof. Every check records the stage the newest image shows, with its date."],
  ["Check the contractor's word", "When your contractor says the decking is done and asks for the next payment, record the claim. We tell you whether the images back it up."],
  ["Know when work stops", "If no new stage shows up for months, you get an email, so you can ask questions before you send more money."],
  ["Photos on the timeline", "Add dated site photos from a relative or a site visit we arrange. They sit next to the satellite images on one timeline."],
];

const faqs = [
  ["Is this a title search or legal opinion?", "No. We watch what is physically happening on your land. If we see activity, or you want to confirm your title, we refer you to a qualified property lawyer or a SURCON-registered surveyor."],
  ["How do you know exactly where my land is?", "From the beacon coordinates on your survey plan. We support the Nigeria West, Mid and East Belts and UTM zones used on Nigerian plans. If you only have a Google Maps pin, we can start from that and refine it later."],
  ["How recent are the images?", "Two kinds. Every plot is scanned automatically about every 5 days with free European Sentinel-2 images. They are only 10 m sharp, so they catch big changes like clearing, sand-filling or flooding, and clouds can hide some days. Free Sentinel-1 radar sees through cloud every few days, so big changes still get noticed in the rainy season. Sharp images, where you can see a fence or a slab, arrive every few months in busy parts of Lagos and Abuja and less often elsewhere. Every report shows the date each image was taken."],
  ["I live abroad. Does this work for me?", "Yes. Most of our clients never visit their land between checks. Reports arrive on WhatsApp and email wherever you are."],
  ["Who can see my documents?", "Only you and our monitoring team. Documents are stored in private storage and are never shared without your permission."],
  ["Can you tell me if my building is being built well?", "No. Satellite images show what can be seen from above: clearing, the foundation footprint, walls, each new floor slab and the roof. They cannot show work inside, the quality of blocks, iron rods or concrete, or whether the structure is sound. For that you need a COREN-registered engineer on site, and we can arrange a site visit with photos."],
  ["What happens when you see something?", "You get an alert with the before and after images and what we saw. You decide what to do next; we can arrange a lawyer, a surveyor or a site visit."],
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div>
            <h1>Know what is happening on your land, before someone else builds on it.</h1>
            <p className="lead">{brand.name} watches your plots in Nigeria from space. We map your boundary from the survey plan and check it regularly for clearing, sand-filling, fencing and building.</p>
            <div className="row">
              <a href="#free-check" className="btn pri">Get a free first check</a>
              <Link href="#how" className="btn">How it works</Link>
            </div>
            <p className="proof">For landowners at home and abroad, families and estates.</p>
          </div>
          <figure>
            <HeroArt />
          </figure>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>Land fraud starts quietly, on land nobody is watching.</h2>
          <p className="sub">Most owners see their plots once a year, if that. By the time a neighbour calls, the land has been cleared, filled and fenced, and a dispute has begun.</p>
          <div className="stats3">
            <div><b>1,500+</b>real estate fraud petitions in Lagos since 2020<div className="src">EFCC figures, reported by TechCabal (2025)</div></div>
            <div><b>1 in 7</b>property enquiries driven by fear of fraud<div className="src">SirFolajomi Buyer Report 2026</div></div>
            <div><b>0</b>site visits needed to start monitoring<div className="src">We work from your survey plan</div></div>
          </div>
        </div>
      </section>

      <section className="band sand" id="how">
        <div className="wrap">
          <h2>How it works</h2>
          <ol className="steps" style={{ padding: 0 }}>
            {steps.map(([t, d]) => (
              <li key={t}><h3>{t}</h3><p className="muted" style={{ margin: 0 }}>{d}</p></li>
            ))}
          </ol>
          <h3 style={{ fontSize: 24, marginTop: 48 }}>What we look for on every check</h3>
          <div className="watchfor">
            {watchFor.map(([t, d]) => <div key={t}>{t}<span>{d}</span></div>)}
          </div>
        </div>
      </section>

      <section className="band" id="building">
        <div className="wrap">
          <h2>Building at home from abroad? Watch the work, not just the land.</h2>
          <p className="sub">Many owners send money for a house and only find out years later how little was built. Tell us your plot is a building project and we track it from foundation to roof.</p>
          <div className="watchfor">
            {buildPoints.map(([t, d]) => <div key={t}>{t}<span>{d}</span></div>)}
          </div>
          <p className="note" style={{ marginTop: 24 }}>Satellites see the building from above. They show progress, not quality. This is not a structural inspection.</p>
        </div>
      </section>

      <section className="band sand" id="pricing">
        <div className="wrap">
          <h2>Simple pricing, per plot, per year</h2>
          <p className="sub">Pay yearly in naira. Your first check is free, so you can see a real report on your own land before you pay.</p>
          <div className="plans">
            {plans.map((p) => (
              <div key={p.id} className={"plan" + ("featured" in p && p.featured ? " featured" : "")}>
                <h3>{p.name}</h3>
                <p className="muted" style={{ margin: "4px 0 0" }}>{p.cadence}</p>
                <div className="price">{p.price ? naira(p.price) : "Let's talk"}</div>
                <span className="tiny muted">{p.price ? "per plot per year" : "for 10 or more plots"}</span>
                <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                <a href="#free-check" className={"btn" + ("featured" in p && p.featured ? " pri" : "")}>Start with a free check</a>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band" id="free-check">
        <div className="wrap leadbox">
          <div>
            <h2>Get a free first check on one plot</h2>
            <p className="sub">Tell us where your land is. We&apos;ll ask for the survey plan on WhatsApp, map the boundary and send you a report with the most recent satellite images.</p>
            <p className="note">A satellite check is an early warning. It is not a legal opinion on title or an official survey.</p>
            <p>Already a client? <Link href="/login">Log in to see your plots</Link>.</p>
          </div>
          <LeadForm />
        </div>
      </section>

      <section className="band sand faq" id="faq">
        <div className="wrap">
          <h2>Questions owners ask</h2>
          <div style={{ marginTop: 24 }}>
            {faqs.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
