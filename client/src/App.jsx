import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import Landing from './pages/Landing';
import { ForgotPasswordPage, GoogleOAuthCallbackPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { Courses, CourseDetail, Learning, Profile } from './pages/StudentPages';
import { DashboardJourney, AssessmentJourney, ResultsJourney, CareersJourney, RoadmapJourney, TrackJourney, ProgressJourney } from './pages/JourneyPages';
import { SearchResultsPage } from './components/GlobalSearch';
import { ResumeBuilder, PortfolioPage, PlannerPage, InterviewPage, MotivationPage } from './pages/StudentToolsPages';
import './styles/global.css';

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading full-loading"><span className="spinner" /> Getting your space ready…</div>;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function HomeEntry() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading full-loading"><span className="spinner" /> Loading your career journey...</div>;
  return user ? <Navigate to="/home" replace /> : <Navigate to="/login" replace />;
}

function GuestEntry({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading full-loading"><span className="spinner" /> Loading your career journey...</div>;
  return user ? <Navigate to="/home" replace /> : children;
}

function NotFound() {
  return <div className="not-found"><div className="brand-icon"><span>✳</span></div><span className="eyebrow">404 · WRONG TURN?</span><h1>This page isn’t on the map.</h1><p>Let’s get you back to a useful next step.</p><a className="button button-primary" href="/dashboard">Back to your dashboard</a></div>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomeEntry />} />
          <Route path="/login" element={<GuestEntry><LoginPage /></GuestEntry>} />
          <Route path="/register" element={<GuestEntry><RegisterPage /></GuestEntry>} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/auth/google/callback" element={<GoogleOAuthCallbackPage />} />
          <Route element={<Protected />}>
            <Route element={<AppLayout />}>
              <Route path="/home" element={<Landing />} />
              <Route path="/dashboard" element={<DashboardJourney />} />
              <Route path="/assessment" element={<AssessmentJourney />} />
              <Route path="/results" element={<ResultsJourney />} />
              <Route path="/careers" element={<CareersJourney />} />
              <Route path="/roadmap" element={<RoadmapJourney />} />
              <Route path="/track" element={<TrackJourney />} />
              <Route path="/progress" element={<ProgressJourney />} />
              <Route path="/search" element={<SearchResultsPage />} />
              <Route path="/courses" element={<Courses />} />
              <Route path="/courses/:id" element={<CourseDetail />} />
              <Route path="/learning" element={<Learning />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/resume" element={<ResumeBuilder />} />
              <Route path="/portfolio" element={<PortfolioPage />} />
              <Route path="/planner" element={<PlannerPage />} />
              <Route path="/interview" element={<InterviewPage />} />
              <Route path="/motivation" element={<MotivationPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
