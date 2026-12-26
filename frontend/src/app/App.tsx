import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { ProfileGoals } from './pages/ProfileGoals';
import { NutritionDemo } from './pages/NutritionDemo';
import { NutritionRecommend } from './pages/NutritionRecommend';
import { WorkoutRecommend } from './pages/WorkoutRecommend';
import { MyPlans } from './pages/MyPlans';
import { FoodLogPage } from './pages/FoodLogPage';
import { WorkoutLogPage } from './pages/WorkoutLogPage';
import { Progress } from './pages/Progress';
import { AdminPage } from './pages/AdminPage';

const router = createBrowserRouter([
  {
    path: '/',
    Component: Layout,
    children: [
      { index: true, Component: Home },
      { path: 'ho-so', Component: ProfileGoals },
      { path: 'khao-sat', Component: () => <Navigate to="/ho-so" replace /> },
      { path: 'demo/dinh-duong', Component: NutritionDemo },
      { path: 'de-xuat/dinh-duong', Component: NutritionRecommend },
      { path: 'de-xuat/tap-luyen', Component: WorkoutRecommend },
      { path: 'bai-tap', Component: () => <Navigate to="/de-xuat/tap-luyen" replace /> },
      { path: 'ke-hoach', Component: MyPlans },
      { path: 'ket-qua', Component: () => <Navigate to="/ke-hoach" replace /> },
      { path: 'nhat-ky/an-uong', Component: FoodLogPage },
      { path: 'nhat-ky/tap-luyen', Component: WorkoutLogPage },
      { path: 'tien-do', Component: Progress },
      { path: 'quan-tri', Component: AdminPage },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
