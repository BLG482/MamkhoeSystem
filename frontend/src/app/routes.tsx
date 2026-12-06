import { createBrowserRouter } from "react-router";
import { RootLayout } from "./components/RootLayout";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { ProductManagement } from "./pages/ProductManagement";
import { ProductDetail } from "./pages/ProductDetail";
import { Categories } from "./pages/Categories";
import { Inventory } from "./pages/Inventory";
import { ImportGoods } from "./pages/ImportGoods";
import { Suppliers } from "./pages/Suppliers";
import { Orders } from "./pages/Orders";
import { Customers } from "./pages/Customers";
import { Employees } from "./pages/Employees";
import { Stores } from "./pages/Stores";
import { POS } from "./pages/POS";

export const router = createBrowserRouter([
  {
    path: "/login",
    Component: Login,
  },
  {
    path: "/",
    Component: RootLayout,
    children: [
      { index: true, Component: Dashboard },
      { path: "products", Component: ProductManagement },
      { path: "products/:id", Component: ProductDetail },
      { path: "categories", Component: Categories },
      { path: "inventory", Component: Inventory },
      { path: "import", Component: ImportGoods },
      { path: "suppliers", Component: Suppliers },
      { path: "pos", Component: POS },
      { path: "orders", Component: Orders },
      { path: "customers", Component: Customers },
      { path: "employees", Component: Employees },
      { path: "stores", Component: Stores },
    ],
  },
]);
