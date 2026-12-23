import { crewEnabled } from './features/crew/enabled';
import { GalleyApp } from './features/galley/GalleyApp';
import { VisitAnalytics } from './components/VisitAnalytics';

const App = () => (
  <>
    <GalleyApp />
    {(!crewEnabled || location.hostname === 'galleypro.vercel.app') && <VisitAnalytics />}
  </>
);

export default App;
