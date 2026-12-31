import { useEffect } from 'react';
import { api, session, updateSessionUser } from '../api/health';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { Home } from './pages/Home';
import { ProfileGoals } from './pages/ProfileGoals';
import { NutritionRecommend } from './pages/NutritionRecommend';
import { WorkoutRecommend } from './pages/WorkoutRecommend';
import { MyPlans } from './pages/MyPlans';
import { FoodLogPage } from './pages/FoodLogPage';
import { WorkoutLogPage } from './pages/WorkoutLogPage';
import { Progress } from './pages/Progress';
import { AdminPage } from './pages/AdminPage';

const router = createBrowserRouter([
  { path: '/dang-nhap', element: <AuthPage mode="login" /> },
  { path: '/dang-ky', element: <AuthPage mode="register" /> },
  { path: '/quan-tri', Component: AdminPage },
  {
    path: '/',
    Component: Layout,
    children: [
      { index: true, Component: Home },
      { path: 'ho-so', Component: ProfileGoals },
      { path: 'khao-sat', element: <Navigate to="/ho-so" replace /> },
      { path: 'demo/dinh-duong', element: <Navigate to="/de-xuat/dinh-duong" replace /> },
      { path: 'de-xuat/dinh-duong', Component: NutritionRecommend },
      { path: 'de-xuat/tap-luyen', Component: WorkoutRecommend },
      { path: 'bai-tap', element: <Navigate to="/de-xuat/tap-luyen" replace /> },
      { path: 'ke-hoach', Component: MyPlans },
      { path: 'ket-qua', element: <Navigate to="/ke-hoach" replace /> },
      { path: 'nhat-ky/an-uong', Component: FoodLogPage },
      { path: 'nhat-ky/tap-luyen', Component: WorkoutLogPage },
      { path: 'tien-do', Component: Progress },
    ],
  },
]);

export default function App() {
  useEffect(() => {
    const initial = session();
    if (!initial) return;
    // Names may have been corrected since the browser cached the login.
    void api<{ display_name: string }>('/auth/me')
      .then(({ display_name }) => {
        const current = session();
        if (current?.token === initial.token && current.user.name === initial.user.name &&
            display_name !== current.user.name) {
          updateSessionUser({ name: display_name });
        }
      })
      .catch(() => {
        // Keep the cached name when offline. The API helper handles expired sessions.
      });
  }, []);
  return <RouterProvider router={router} />;
}
