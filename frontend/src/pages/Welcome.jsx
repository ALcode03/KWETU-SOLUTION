import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { heroSlides } from "../heroSlides.js";

const SLIDE_INTERVAL_MS = 4500;

function HeroSlideshow({ slides }) {
  const [index, setIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(media.matches);
    const onChange = (event) => setReducedMotion(event.matches);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (slides.length < 2 || reducedMotion) return undefined;
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [slides.length, reducedMotion]);

  if (slides.length === 0) return null;

  return (
    <div className="hero-slideshow" aria-hidden="true">
      <div className="hero-slides">
        {slides.map((slide, slideIndex) => (
          <div
            key={slide.src}
            className={`hero-slide ${slideIndex === index ? "hero-slide-active" : ""}`}
            style={{ backgroundImage: `url("${slide.src}")`, backgroundPosition: slide.position || "center" }}
          />
        ))}
      </div>
      <div className="hero-scrim" />
    </div>
  );
}

export function Welcome() {
  return (
    <div className="welcome">
      <section className="hero">
        <HeroSlideshow slides={heroSlides} />
        <div className="container hero-content">
          <p className="eyebrow">Goma, Democratic Republic of the Congo</p>
          <h1>Find a place that feels like home in Goma.</h1>
          <p className="tagline">
            Honest apartment and house listings from local owners. Compare neighborhoods,
            daily prices and long-stay options, then talk directly with the owner.
          </p>
          <div className="hero-actions">
            <Link to="/listings" className="btn btn-primary btn-large">Browse listings</Link>
            <Link to="/register" className="btn btn-outline btn-large">Create an account</Link>
          </div>
        </div>
      </section>

      <section className="container why-section">
        <h2>Why Kwetu Solution?</h2>
        <div className="why-grid">
          <article className="why-card">
            <h3>Clear prices and availability</h3>
            <p>
              Every card shows the neighborhood, property type, daily price or long-stay notice,
              and whether the place is still available — no hidden contact details.
            </p>
          </article>
          <article className="why-card">
            <h3>Talk directly with owners</h3>
            <p>
              Send a message about a place you like. One conversation per listing keeps your
              questions, answers and agreements together.
            </p>
          </article>
          <article className="why-card">
            <h3>Built for Goma</h3>
            <p>
              Neighborhoods such as Himbi, Virunga, Ville, Kituku, Kyeshero, Katoyi and Le Volcan,
              with options for daily, short and long stays.
            </p>
          </article>
        </div>
        <p className="why-cta">
          <Link to="/listings" className="btn btn-primary">See available places</Link>
        </p>
      </section>
    </div>
  );
}
