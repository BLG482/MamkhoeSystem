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
  return <RouterProvider router={router} />;
}
