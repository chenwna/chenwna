import { Route, Routes } from 'react-router-dom';

import { AdminLayout } from './layouts/AdminLayout';
import { CandidateLayout } from './layouts/CandidateLayout';

import CandidateHome from './pages/candidate/Home';
import CandidateApply from './pages/candidate/Apply';
import CandidateApplySuccess from './pages/candidate/ApplySuccess';
import CandidatePortal from './pages/candidate/Portal';
import CandidatePortalDetail from './pages/candidate/PortalDetail';
import CandidateOfferRespond from './pages/candidate/OfferRespond';

import AdminDashboard from './pages/admin/Dashboard';
import AdminApplications from './pages/admin/Applications';
import AdminApplicationDetail from './pages/admin/ApplicationDetail';
import AdminInterviews from './pages/admin/Interviews';
import AdminOffers from './pages/admin/Offers';
import AdminOfferDetail from './pages/admin/OfferDetail';
import AdminApprovals from './pages/admin/Approvals';
import AdminAnalytics from './pages/admin/Analytics';
import AdminLinks from './pages/admin/Links';
import AdminCompanies from './pages/admin/Companies';
import AdminJobs from './pages/admin/Jobs';
import AdminSkills from './pages/admin/Skills';
import AdminUsers from './pages/admin/Users';
import AdminRoles from './pages/admin/Roles';
import AdminNotifications from './pages/admin/Notifications';
import AdminAudit from './pages/admin/Audit';
import AdminPrivacy from './pages/admin/Privacy';
import AdminSettings from './pages/admin/Settings';

import NotFound from './pages/NotFound/NotFound';

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<CandidateLayout />}>
        <Route path="/" element={<CandidateHome />} />
        <Route path="/apply/success" element={<CandidateApplySuccess />} />
        <Route path="/apply/:token" element={<CandidateApply />} />
        <Route path="/portal" element={<CandidatePortal />} />
        <Route path="/portal/:token" element={<CandidatePortalDetail />} />
        <Route path="/offers/respond/:token" element={<CandidateOfferRespond />} />
      </Route>

      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="applications" element={<AdminApplications />} />
        <Route path="applications/:id" element={<AdminApplicationDetail />} />
        <Route path="interviews" element={<AdminInterviews />} />
        <Route path="offers" element={<AdminOffers />} />
        <Route path="offers/:id" element={<AdminOfferDetail />} />
        <Route path="approvals" element={<AdminApprovals />} />
        <Route path="analytics" element={<AdminAnalytics />} />
        <Route path="links" element={<AdminLinks />} />
        <Route path="companies" element={<AdminCompanies />} />
        <Route path="jobs" element={<AdminJobs />} />
        <Route path="skills" element={<AdminSkills />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="roles" element={<AdminRoles />} />
        <Route path="notifications" element={<AdminNotifications />} />
        <Route path="audit" element={<AdminAudit />} />
        <Route path="privacy" element={<AdminPrivacy />} />
        <Route path="settings" element={<AdminSettings />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;
