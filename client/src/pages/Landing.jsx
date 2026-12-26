import { Link } from 'react-router-dom';
import { Brain, Check, ClipboardCheck, Rocket, Signpost, TrendingUp } from 'lucide-react';
import careerPathArtwork from '../assets/student-career-path.svg';
import targetArtwork from '../assets/target-career.svg';

const features = [
  ['Smart Assessment', 'Answer thoughtful questions about your interests, skills, strengths, and career preferences.', ClipboardCheck],
  ['Career Recommendation', 'See career matches based on your assessment answers.', Brain],
  ['Personalized Roadmap', 'Receive a step-by-step learning roadmap tailored to your selected career path.', Signpost],
  ['Track & Achieve', 'Track your goals, projects, and learning as you get ready for work.', Rocket],
  ['Progress Tracking', 'See your skills, completed steps, and learning progress in one place.', TrendingUp],
];

export default function Landing() {
  return (
    <div className="public-career-home">
      <section className="public-hero" id="home">
        <div className="public-hero-copy">
          <h1>Build Your Career Path</h1>
          <p>Answer a short assessment to explore careers and get a clear plan for what to learn next.</p>
          <div className="public-hero-actions">
            <Link className="button button-primary" to="/assessment">Get Started</Link>
            <a className="button button-outline" href="#journey-features">Learn More</a>
          </div>
          <div className="public-hero-proof">
            <span><Check size={17} />10 thoughtful questions</span>
            <span><Check size={17} />50 career domains</span>
            <span><Check size={17} />Personalized guidance</span>
          </div>
        </div>
        <img className="public-career-visual" src={careerPathArtwork} alt="Open laptop displaying a connected career roadmap: Learn Skills, Complete Courses, Build Projects, and Career Ready, with code, skills, progress, and achievement panels" />
      </section>
      <section className="public-feature-grid" id="journey-features" aria-label="How Smart Career Path helps">
        {features.map(([title, description, Icon], index) => (
          <article className="public-feature-card" key={title}>
            <span className={`public-feature-icon tone-${index}`}><Icon size={25} /></span>
            <h2>{title}</h2><p>{description}</p>
          </article>
        ))}
      </section>
      <section className="public-bottom-cta">
        <img className="public-target-artwork" src={targetArtwork} alt="Purple target and arrow beside books and a small plant" />
        <div>
          <h2>Ready to discover what fits you?</h2>
          <p>Your personalized career journey starts with one honest assessment.</p>
          <Link className="button button-primary" to="/assessment">Start Your Assessment</Link>
        </div>
      </section>
    </div>
  );
}
