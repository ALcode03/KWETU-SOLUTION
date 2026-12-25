import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth.jsx";
import { Footer, Header, Spinner } from "./components.jsx";
import { Welcome } from "./pages/Welcome.jsx";
import { Listings } from "./pages/Listings.jsx";
import { ListingDetail } from "./pages/ListingDetail.jsx";
import { Login, Register } from "./pages/Auth.jsx";
import { ListingForm, OwnerListings } from "./pages/Owner.jsx";
import { ConversationThread, Inbox } from "./pages/Inbox.jsx";
import { Admin } from "./pages/Admin.jsx";

function Protected({ children, adminOnly = false }) {
  const { user, loading, isAdmin } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="container page-section"><Spinner label="Checking your session…" /></div>;
  }
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (adminOnly && !isAdmin) return <Navigate to="/listings" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="app-shell">
          <Header />
          <main className="site-main">
            <Routes>
              <Route path="/" element={<Welcome />} />
              <Route path="/listings" element={<Listings />} />
              <Route path="/listings/:id" element={<ListingDetail />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/my-listings" element={<Protected><OwnerListings /></Protected>} />
              <Route path="/my-listings/new" element={<Protected><ListingForm /></Protected>} />
              <Route path="/my-listings/:id/edit" element={<Protected><ListingForm /></Protected>} />
              <Route path="/inbox" element={<Protected><Inbox /></Protected>} />
              <Route path="/inbox/:id" element={<Protected><ConversationThread /></Protected>} />
              <Route path="/admin" element={<Protected adminOnly><Admin /></Protected>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}
