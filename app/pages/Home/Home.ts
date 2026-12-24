import MusicSelector from "../../components/MusicSelector/MusicSelector";
import Visualizer from "../../components/visualizer/Visualizer";

let showAnalyzer: ReturnType<typeof MusicSelector.init>;

export default {
  render() {
    return `
      ${Visualizer.render()}
      ${MusicSelector.render()}
    `;
  },
  init(openAnalyzer: (file: File) => void, uploadVisible: boolean) {
    Visualizer.init();
    showAnalyzer = MusicSelector.init(openAnalyzer);
    if (uploadVisible) showAnalyzer();
  },
  suspend() {
    Visualizer.suspend();
  },
  showUpload() {
    showAnalyzer();
  },
  resume(uploadVisible: boolean) {
    if (uploadVisible) showAnalyzer();
    Visualizer.resume();
  }
};
