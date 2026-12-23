import { crewEnabled } from './features/crew/enabled';
import { GalleyApp } from './features/galley/GalleyApp';
import { VisitAnalytics } from './components/VisitAnalytics';

const App = () => (
  <>
    <GalleyApp />
    {!crewEnabled && <VisitAnalytics />}
  </>
);

export default App;
