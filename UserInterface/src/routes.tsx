import { Navigate, Route, Routes } from 'react-router-dom';
import { ParentLayout } from '@/layouts/ParentLayout';
import { Showcase } from '@/features/dev/Showcase';

import { AuthPage } from '@/features/auth/AuthPage';
import { RequireRole } from '@/features/auth/RequireRole';

// Import newly created parent pages
import { DashboardPage } from '@/features/parent/DashboardPage';
import { FamilyPage } from '@/features/parent/FamilyPage';
import { TasksPage } from '@/features/parent/TasksPage';
import { LibraryPage } from '@/features/parent/LibraryPage';
import { RulesPage } from '@/features/parent/RulesPage';
import { PlaytimePage } from '@/features/parent/PlaytimePage';
import { SettingsPage } from '@/features/parent/SettingsPage';

/**
 * The single, flat route table with Jules's authentication & role guards.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<AuthPage />} />

      <Route
        path="/parent"
        element={
          <RequireRole role="parent">
            <ParentLayout />
          </RequireRole>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="family" element={<FamilyPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="rules" element={<RulesPage />} />
        <Route path="playtime" element={<PlaytimePage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="/dev/components" element={<Showcase />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}