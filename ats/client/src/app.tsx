import { Route, Routes } from 'react-router-dom';

import CandidateLayout from './layouts/CandidateLayout';
import AdminLayout from './layouts/AdminLayout';
import NotFound from './pages/NotFound/NotFound';

import Home from './pages/candidate/Home';
import Apply from './pages/candidate/Apply';
import ApplySuccess from './pages/candidate/ApplySuccess';
import Portal from './pages/candidate/Portal';
import PortalDetail from './pages/candidate/PortalDetail';
import OfferRespond from './pages/candidate/OfferRespond';

import Dashboard from './pages/admin/Dashboard';
import Applications from './pages/admin/Applications';
import ApplicationDetail from './pages/admin/ApplicationDetail';
import Interviews from './pages/admin/Interviews';
import Offers from './pages/admin/Offers';
import OfferDetail from './pages/admin/OfferDetail';
import Approvals from './pages/admin/Approvals';
import Analytics from './pages/admin/Analytics';
import Links from './pages/admin/Links';
import Companies from './pages/admin/Companies';
import Jobs from './pages/admin/Jobs';
import Skills from './pages/admin/Skills';
import Users from './pages/admin/Users';
import Roles from './pages/admin/Roles';
import Notifications from './pages/admin/Notifications';
import Audit from './pages/admin/Audit';
import Privacy from './pages/admin/Privacy';
import Settings from './pages/admin/Settings';

const RoutesComponent = () => (
  <Routes>
    <Route element={<CandidateLayout />}>
      <Route index element={<Home />} />
      <Route path="apply/success" element={<ApplySuccess />} />
      <Route path="apply/:token" element={<Apply />} />
      <Route path="portal" element={<Portal />} />
      <Route path="portal/:token" element={<PortalDetail />} />
      <Route path="offers/respond/:token" element={<OfferRespond />} />
    </Route>

    <Route path="/admin" element={<AdminLayout />}>
      <Route index element={<Dashboard />} />
      <Route path="applications" element={<Applications />} />
      <Route path="applications/:id" element={<ApplicationDetail />} />
      <Route path="interviews" element={<Interviews />} />
      <Route path="offers" element={<Offers />} />
      <Route path="offers/:id" element={<OfferDetail />} />
      <Route path="approvals" element={<Approvals />} />
      <Route path="analytics" element={<Analytics />} />
      <Route path="links" element={<Links />} />
      <Route path="companies" element={<Companies />} />
      <Route path="jobs" element={<Jobs />} />
      <Route path="skills" element={<Skills />} />
      <Route path="users" element={<Users />} />
      <Route path="roles" element={<Roles />} />
      <Route path="notifications" element={<Notifications />} />
      <Route path="audit" element={<Audit />} />
      <Route path="privacy" element={<Privacy />} />
      <Route path="settings" element={<Settings />} />
    </Route>

    <Route path="*" element={<NotFound />} />
  </Routes>
);

export default RoutesComponent;
