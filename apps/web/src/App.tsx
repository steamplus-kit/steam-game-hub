import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { useIdleStore } from './store/idleStore';

function App() {
  useEffect(() => {
    void useIdleStore.getState().initEventListeners();
  }, []);

  return <RouterProvider router={router} />;
}

export default App;
